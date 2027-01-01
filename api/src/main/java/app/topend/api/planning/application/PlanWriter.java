package app.topend.api.planning.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.TimeoutException;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import app.topend.api.planning.application.port.in.NoAim;
import app.topend.api.planning.application.port.in.PlanAsk;
import app.topend.api.planning.application.port.in.PlanRequestsUseCase;
import app.topend.api.planning.application.port.in.PlanRulesUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Plans;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Proposal;
import app.topend.api.planning.application.port.out.AimSource;
import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Aims;
import app.topend.api.planning.domain.Answer;
import app.topend.api.planning.domain.Asked;
import app.topend.api.planning.domain.Broken;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.PlanTask;
import app.topend.api.planning.domain.RuleCheck;
import app.topend.api.planning.domain.RuleForm;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.Written;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Scheduler;
import reactor.core.scheduler.Schedulers;

/**
 * Has the AI write a plan and checks each answer in code: one that breaks a rule or is not complete is
 * never saved as a plan, and is written again at most three times (R50, R168). The log holds numbers
 * and the type of a failed rule, nothing else (R188).
 */
@Service
public class PlanWriter implements PlanRequestsUseCase {

	static final int MOST_ANSWERS = 4;

	private static final Logger log = LoggerFactory.getLogger(PlanWriter.class);

	private final PlanRequests requests;

	private final TrainingPlansUseCase plans;

	private final PlanRulesUseCase rules;

	private final AimSource aims;

	private final PlanRecordsReader records;

	private final PlanAi ai;

	private final PlanningGate gate;

	private final Clock clock;

	private final Scheduler worker;

	private final Scheduler timer;

	@Autowired
	public PlanWriter(PlanRequests requests, TrainingPlansUseCase plans, PlanRulesUseCase rules, AimSource aims,
			PlanRecordsReader records, PlanAi ai, PlanningGate gate) {
		this(requests, plans, rules, aims, records, ai, gate, Clock.systemUTC(), Schedulers.boundedElastic(),
				Schedulers.parallel());
	}

	/**
	 * @param worker where a plan is written, away from the web request
	 * @param timer what the limits of time are counted on
	 */
	public PlanWriter(PlanRequests requests, TrainingPlansUseCase plans, PlanRulesUseCase rules, AimSource aims,
			PlanRecordsReader records, PlanAi ai, PlanningGate gate, Clock clock, Scheduler worker, Scheduler timer) {
		this.requests = requests;
		this.plans = plans;
		this.rules = rules;
		this.aims = aims;
		this.records = records;
		this.ai = ai;
		this.gate = gate;
		this.clock = clock;
		this.worker = worker;
		this.timer = timer;
	}

	/** The writing starts inside the gate's work, which goes on when the caller leaves (R166). */
	@Override
	public Mono<Asking> ask(PlanAsk ask, String author) {
		return this.plans.plans().then(Mono.defer(() -> {
			DeviceIds.check(ask.id(), "id");
			return this.gate.write(Mono.zip(this.requests.settled(), this.plans.plans())
				.flatMap(read -> ask(ask, read.getT1(), read.getT2(), author)));
		}));
	}

	private Mono<Asking> ask(PlanAsk ask, List<PlanRequest> saved, Plans plans, String author) {
		PlanAsk.Span span = ask.span(plans.today());
		Optional<PlanRequest> same = saved.stream().filter(request -> request.id().equals(ask.id())).findFirst();
		if (same.filter(request -> request.kind() != span.kind()).isPresent()) {
			throw new Refused("id");
		}
		Optional<PlanRequest> there = same.or(() -> saved.stream()
			.filter(request -> request.kind() == span.kind() && request.running())
			.findFirst());
		if (there.isPresent()) {
			return Mono.just(new Asking(there.get(), true));
		}
		return this.aims.aims().flatMap(aims -> {
			if (aims.active().isEmpty()) {
				return Mono.error(new NoAim(aims.hidden()));
			}
			Instant now = SavedTimes.after(now(), Stream.concat(saved.stream().map(PlanRequest::askedAt),
					plans.saved().stream().map(TrainingPlanVersion::savedAt)));
			PlanRequest request = new PlanRequest(ask.id(), span.kind(), span.first(), span.last(), plans.today(),
					plans.zone().getId(), now, null, null, null, null, author, now);
			return this.requests.add(request)
				.thenReturn(new Asking(request, false))
				.doOnNext(_ -> write(request).subscribeOn(this.worker).subscribe());
		});
	}

	private Mono<Void> write(PlanRequest request) {
		Run run = new Run(request, this.ai.model());
		return this.records.read()
			.flatMap(records -> answer(run, records, PlanTask.of(run.asked(records.confirmed(), aims(records)))))
			.timeout(PlanRequest.LONGEST, this.timer)
			.onErrorResume(failed -> this.gate.write(this.requests.running(request.id())
				.flatMap(_ -> end(run, failed instanceof TimeoutException ? End.slow : End.silent, null))))
			.onErrorComplete()
			.doFinally(_ -> log.info("Plan: {} ms, {} tokens, {} answers, failed rule {}", run.time().toMillis(),
					run.tokens, run.answers, run.failed == null ? "none" : run.failed));
	}

	/** One answer; when it does not do and one is left, the next. */
	private Mono<Void> answer(Run run, PlanRecords records, String task) {
		return Mono.defer(() -> this.ai.write(records, task))
			.timeout(PlanAi.LONGEST, this.timer)
			.switchIfEmpty(Mono.error(PlanAi.NoAnswer::new))
			.flatMap(reply -> {
				run.answered(reply);
				return this.gate.write(this.requests.running(run.request.id())
					.flatMap(_ -> Mono.zip(this.plans.plans(), this.rules.rules(), this.aims.aims()))
					.flatMap(now -> judge(run, records, reply.answer(), now.getT1(), now.getT2(), now.getT3())));
			})
			.flatMap(again -> answer(run, records, again));
	}

	/**
	 * Checks an answer against what is saved now, since the owner can change it while the plan is
	 * written. Answers the task of the next try, or nothing when the request has ended.
	 */
	private Mono<String> judge(Run run, PlanRecords records, Answer answer, Plans plans, List<RuleVersion> rules,
			Aims aims) {
		if (run.request.last().isBefore(plans.today())) {
			return end(run, End.slow, null).then(Mono.empty());
		}
		Days confirmed = plans.confirmed().days();
		Asked asked = run.asked(confirmed, aims.active().stream().map(Named::aim).collect(Collectors.toSet()));
		if (!asked.complete(answer)) {
			return again(run, PlanTask.afterIncomplete(asked), End.part, null);
		}
		Days days = asked.plan(answer);
		List<Broken> broken = RuleCheck.broken(days, confirmed, rules.stream().map(RuleVersion::rule).toList());
		if (!broken.isEmpty()) {
			String first = broken.getFirst().rule().id();
			run.failed = rules.stream()
				.filter(version -> version.ruleId().equals(first))
				.map(version -> version.form().type())
				.findFirst()
				.orElse(null);
			return again(run, PlanTask.afterBroken(asked, broken), End.rule, first);
		}
		Written written = new Written(asked.reason(answer), records.sources(),
				records.aims().stream().map(AimResult::aim).toList(), run.made());
		return this.plans
			.propose(new Proposal(UUID.randomUUID().toString(), run.request.id(), run.request.kind(), days, written),
					run.request.author())
			.then(end(run, End.written, null).onErrorComplete())
			.then(Mono.empty());
	}

	private Mono<String> again(Run run, String task, End end, String ruleId) {
		return run.answers < MOST_ANSWERS ? Mono.just(task) : end(run, end, ruleId).then(Mono.empty());
	}

	private Mono<Void> end(Run run, End end, String ruleId) {
		return Mono.defer(() -> this.requests.end(run.request, end, ruleId,
				end == End.written ? run.request.id() : null, run.made()));
	}

	private static Set<Aim> aims(PlanRecords records) {
		return records.aims().stream().map(AimResult::aim).collect(Collectors.toSet());
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

	/** What one request took so far. Its steps follow each other, on changing threads. */
	private final class Run {

		private final PlanRequest request;

		private volatile String model;

		private volatile long tokens;

		private volatile int answers;

		private volatile RuleForm.Type failed;

		private Run(PlanRequest request, String model) {
			this.request = request;
			this.model = model;
		}

		void answered(PlanAi.Reply reply) {
			this.model = reply.model() == null ? this.model : reply.model();
			this.tokens = this.tokens + reply.tokens();
			this.answers = this.answers + 1;
		}

		Asked asked(Days confirmed, Set<Aim> active) {
			return new Asked(this.request.kind(), this.request.first(), this.request.last(), this.request.askedAtLocal(),
					confirmed, active);
		}

		Duration time() {
			return Duration.between(this.request.askedAt(), now());
		}

		Made made() {
			return new Made(this.model, (int) time().plusMillis(500).toSeconds(), this.tokens, this.answers);
		}

	}

}
