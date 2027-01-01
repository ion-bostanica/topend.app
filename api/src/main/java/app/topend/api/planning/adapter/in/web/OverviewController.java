package app.topend.api.planning.adapter.in.web;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.planning.application.port.in.OverviewUseCase;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.Origin;
import app.topend.api.planning.domain.Overridden;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.Recorded;
import app.topend.api.planning.domain.Trained;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.Written;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/** What the week plan in Body and the day plan on Today show (R162, R165, R182, R186). */
@RestController
public class OverviewController {

	private final OverviewUseCase plans;

	public OverviewController(OverviewUseCase plans) {
		this.plans = plans;
	}

	@GetMapping("/planning")
	public Mono<OverviewAnswer> overview() {
		return this.plans.overview().map(OverviewAnswer::of);
	}

	/** @param waiting by kind, week or day, as are {@code running} and {@code outcomes} */
	record OverviewAnswer(LocalDate today, String zone, List<AimAnswer> aims, boolean hidden, List<DayAnswer> days,
			List<ConfirmedAnswer> confirmed, Map<PlanKind, WaitingAnswer> waiting, Map<PlanKind, RequestAnswer> running,
			Map<PlanKind, OutcomeAnswer> outcomes) {

		static OverviewAnswer of(OverviewUseCase.Overview all) {
			return new OverviewAnswer(all.today(), all.zone().getId(), all.aims().stream().map(AimAnswer::of).toList(),
					all.hidden(), all.days().stream().map(DayAnswer::of).toList(),
					all.confirmed().stream().map(ConfirmedAnswer::of).toList(),
					byKind(all.waiting(), plan -> plan.about().last().kind(), WaitingAnswer::of),
					byKind(all.running(), PlanRequest::kind, RequestAnswer::of),
					byKind(all.outcomes(), outcome -> outcome.request().kind(), OutcomeAnswer::of));
		}

		private static <T, A> Map<PlanKind, A> byKind(List<T> all, Function<T, PlanKind> kind, Function<T, A> answer) {
			return all.stream().collect(Collectors.toMap(kind, answer));
		}

	}

	enum AimState {

		active, ended,

		/** Removed or erased (R186). */
		gone

	}

	/**
	 * The fields after {@code state} have the names they have in the answers of goals and habits.
	 *
	 * @param name of a goal, or null; {@code text} is that of a habit
	 */
	record AimAnswer(Aim aim, AimState state, String name, String text, String measure, String kind, String how,
			String unit, String way, String op, Double amount, Integer days) {

		static AimAnswer of(OverviewUseCase.Served served) {
			Named named = served.named();
			if (named == null) {
				return new AimAnswer(served.aim(), AimState.gone, null, null, null, null, null, null, null, null, null,
						null);
			}
			boolean goal = named.aim().kind() == Aim.Kind.goal;
			return new AimAnswer(named.aim(), named.active() ? AimState.active : AimState.ended,
					goal ? named.name() : null, goal ? null : named.name(), named.measure(), named.kind(), named.how(),
					named.unit(), named.way(), named.op(), named.amount(), named.days());
		}

	}

	/** @param sessions null for a day without a plan, none for a rest day */
	record DayAnswer(LocalDate date, String plan, DayType type, List<SessionAnswer> sessions, RecordedAnswer recorded) {

		static DayAnswer of(OverviewUseCase.Day day) {
			return new DayAnswer(day.date(), day.planId(), day.type(),
					day.planId() == null ? null
							: day.sessions().stream().map(origin -> SessionAnswer.of(origin, false)).toList(),
					RecordedAnswer.of(day.recorded()));
		}

	}

	/**
	 * @param start by the clock on the wall, as HH:mm
	 * @param stays of a plan that waits: whether it started before the plan was asked for
	 * @param byOwner null for a session as the AI wrote it
	 */
	record SessionAnswer(String start, String kind, int minutes, Effort effort, String reason, Aim aim, boolean stays,
			ByOwnerAnswer byOwner) {

		static SessionAnswer of(Origin origin, boolean stays) {
			PlannedSession session = origin.session();
			return new SessionAnswer(session.start().toString(), session.kind(), session.minutes(), session.effort(),
					session.reason(), session.aim(), stays,
					origin.byOwner() == null ? null : new ByOwnerAnswer(origin.byOwner(), origin.added()));
		}

		static SessionAnswer of(PlannedSession session) {
			return of(new Origin(session, null, false), false);
		}

	}

	/** @param added false for a session that took another one's place */
	record ByOwnerAnswer(Instant at, boolean added) {
	}

	record RecordedAnswer(Recorded.State state, List<ActivityAnswer> activities) {

		static RecordedAnswer of(Recorded recorded) {
			return recorded == null ? null : new RecordedAnswer(recorded.state(),
					recorded.activities().stream().map(ActivityAnswer::of).toList());
		}

	}

	/**
	 * @param kind the watch's own word
	 * @param start by the clock where it began, as HH:mm
	 */
	record ActivityAnswer(String kind, String start, Long seconds, Double meters) {

		static ActivityAnswer of(Trained activity) {
			return new ActivityAnswer(activity.kind(),
					activity.start().toLocalTime().withSecond(0).withNano(0).toString(), activity.seconds(),
					activity.meters());
		}

	}

	/**
	 * @param versionId the last version, which a save names as {@code after}
	 * @param rules as they were when the plan was checked, guidance among them
	 * @param reason why a day plan differs from what was confirmed for the day, or null
	 * @param aims the goals and habits it was built from
	 * @param touched whether its sessions differ from what the AI wrote
	 */
	record AboutAnswer(String id, PlanKind kind, String versionId, String seen, List<RuleAnswer> rules,
			List<OverriddenAnswer> overridden, String reason, List<Written.BuiltFrom> builtFrom, List<Aim> aims,
			String model, int seconds, int answers, boolean touched) {

		static AboutAnswer of(OverviewUseCase.About about) {
			TrainingPlanVersion last = about.last();
			Written written = about.written();
			Made made = written.made();
			return new AboutAnswer(last.planId(), last.kind(), last.id(), about.seen(),
					last.rules().stream().map(RuleAnswer::of).toList(),
					last.overridden().stream().map(OverriddenAnswer::of).toList(), written.reason(),
					written.builtFrom(), written.aims(), made.model(), made.seconds(), made.answers(), about.touched());
		}

	}

	record RuleAnswer(String id, String words, boolean checked) {

		static RuleAnswer of(KeptRule rule) {
			return new RuleAnswer(rule.ruleId(), rule.words(), rule.checked());
		}

	}

	/** @param at when the owner first confirmed against it (R83) */
	record OverriddenAnswer(String id, Instant at) {

		static OverriddenAnswer of(Overridden overridden) {
			return new OverriddenAnswer(overridden.ruleId(), overridden.at());
		}

	}

	/** @param before of a day plan: what was confirmed for the day until then, null without a plan */
	record ConfirmedAnswer(AboutAnswer about, List<LocalDate> dates, Instant confirmedAt, Instant changedAt,
			List<SessionAnswer> before) {

		static ConfirmedAnswer of(OverviewUseCase.ConfirmedPlan plan) {
			return new ConfirmedAnswer(AboutAnswer.of(plan.about()), plan.dates(), plan.confirmedAt(),
					plan.changedAt(),
					plan.before() == null ? null : plan.before().stream().map(SessionAnswer::of).toList());
		}

	}

	record WaitingAnswer(AboutAnswer about, List<WaitingDayAnswer> days) {

		static WaitingAnswer of(OverviewUseCase.WaitingPlan plan) {
			return new WaitingAnswer(AboutAnswer.of(plan.about()),
					plan.days().stream().map(WaitingDayAnswer::of).toList());
		}

	}

	record WaitingDayAnswer(LocalDate date, DayType type, List<SessionAnswer> sessions) {

		static WaitingDayAnswer of(OverviewUseCase.WaitingDay day) {
			return new WaitingDayAnswer(day.date(), day.type(),
					day.sessions()
						.stream()
						.map(session -> SessionAnswer.of(session.origin(), session.stays()))
						.toList());
		}

	}

	record RequestAnswer(String id, LocalDate first, LocalDate last, Instant askedAt) {

		static RequestAnswer of(PlanRequest request) {
			return new RequestAnswer(request.id(), request.first(), request.last(), request.askedAt());
		}

	}

	/**
	 * @param end rule, part, silent, slow or restart
	 * @param rule the words of the rule that kept failing, or null
	 */
	record OutcomeAnswer(String id, LocalDate first, LocalDate last, Instant askedAt, PlanRequest.End end,
			String rule) {

		static OutcomeAnswer of(OverviewUseCase.Outcome outcome) {
			PlanRequest request = outcome.request();
			return new OutcomeAnswer(request.id(), request.first(), request.last(), request.askedAt(), request.end(),
					outcome.rule());
		}

	}

}
