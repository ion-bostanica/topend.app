package app.topend.api.planning.application;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.planning.application.port.in.OverviewUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Plans;
import app.topend.api.planning.application.port.out.AimSource;
import app.topend.api.planning.application.port.out.RuleStore;
import app.topend.api.planning.application.port.out.WatchSource;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Aims;
import app.topend.api.planning.domain.Confirmed;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.Origin;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.Recorded;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import app.topend.api.planning.domain.WatchedDay;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Puts together what both plan screens show; nothing of it is saved. */
@Service
public class OverviewService implements OverviewUseCase {

	private final TrainingPlansUseCase plans;

	private final PlanRequests requests;

	private final RuleStore rules;

	private final AimSource aims;

	private final WatchSource watch;

	public OverviewService(TrainingPlansUseCase plans, PlanRequests requests, RuleStore rules, AimSource aims,
			WatchSource watch) {
		this.plans = plans;
		this.requests = requests;
		this.rules = rules;
		this.aims = aims;
		this.watch = watch;
	}

	/** Requests are read before plans: one that ends in between still shows as running, never as nothing. */
	@Override
	public Mono<Overview> overview() {
		return this.requests.all()
			.flatMap(requests -> this.plans.plans()
				.flatMap(plans -> Mono
					.zip(this.rules.all().collectList(), this.aims.aims(),
							this.watch.days(monday(plans.today()), plans.today(), plans.zone()))
					.map(read -> new Reading(plans, last(requests), read.getT1(), read.getT2(),
							read.getT3().stream().collect(Collectors.toMap(WatchedDay::date, Function.identity())))
						.overview())));
	}

	private static LocalDate monday(LocalDate today) {
		return today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
	}

	/** The request of each kind that was asked last, the week first. */
	private static List<PlanRequest> last(List<PlanRequest> requests) {
		return Stream.of(PlanKind.values())
			.flatMap(kind -> requests.stream()
				.filter(request -> request.kind() == kind)
				.max(Comparator.comparing(PlanRequest::askedAt))
				.stream())
			.toList();
	}

	private record Reading(Plans plans, List<PlanRequest> requests, List<RuleVersion> rules, Aims aims,
			Map<LocalDate, WatchedDay> watched) {

		Overview overview() {
			List<Day> days = monday(today()).datesUntil(monday(today()).plusWeeks(2)).map(this::day).toList();
			Set<LocalDate> dates = days.stream().map(Day::date).collect(Collectors.toSet());
			List<ConfirmedPlan> confirmed = this.plans.saved()
				.stream()
				.filter(version -> version.action() == Action.confirm)
				.flatMap(version -> confirmed(version, dates).stream())
				.toList();
			List<WaitingPlan> waiting = this.plans.waiting().stream().map(this::waiting).toList();
			return new Overview(today(), this.plans.zone(), served(days, confirmed, waiting), this.aims.hidden(), days,
					confirmed, waiting, withoutPlan().filter(PlanRequest::running).toList(),
					outcomes());
		}

		private LocalDate today() {
			return this.plans.today();
		}

		private Day day(LocalDate date) {
			Days days = this.plans.confirmed().days();
			boolean planned = days.covers(date);
			Recorded recorded = date.equals(today()) || planned && date.isBefore(today())
					? this.watched.get(date).recorded() : null;
			return new Day(date, planned ? this.plans.confirmed().setBy().get(date).planId() : null, days.type(date),
					Origin.confirmed(this.plans.saved(), date), recorded);
		}

		private Optional<ConfirmedPlan> confirmed(TrainingPlanVersion confirm, Set<LocalDate> shown) {
			String planId = confirm.planId();
			List<TrainingPlanVersion> saved = this.plans.saved();
			Days own = this.plans.confirmed().ofPlan(planId, saved);
			List<LocalDate> dates = own.dates().stream().filter(shown::contains).toList();
			if (dates.isEmpty()) {
				return Optional.empty();
			}
			TrainingPlanVersion changed = this.plans.confirmed()
				.lastOn(this.plans.confirmed().datesOf(planId, saved))
				.filter(version -> !version.equals(confirm))
				.orElse(null);
			return Optional.of(new ConfirmedPlan(about(planId, own), dates, confirm.savedAt(),
					changed == null ? null : changed.savedAt(),
					confirm.kind() == PlanKind.day ? before(confirm) : null));
		}

		private List<PlannedSession> before(TrainingPlanVersion confirm) {
			List<TrainingPlanVersion> saved = this.plans.saved();
			Days before = Confirmed.of(saved.subList(0, saved.indexOf(confirm))).days();
			return confirm.days().dates().stream().filter(before::covers).findFirst().map(before::on).orElse(null);
		}

		private About about(String planId, Days present) {
			List<TrainingPlanVersion> versions = this.plans.saved()
				.stream()
				.filter(version -> version.planId().equals(planId))
				.toList();
			TrainingPlanVersion proposed = versions.getFirst();
			return new About(versions.getLast(), this.plans.seen(planId), proposed.written(),
					!present.training().equals(proposed.days().only(present::covers).training()));
		}

		private WaitingPlan waiting(TrainingPlanVersion version) {
			Days left = version.days().from(today());
			LocalDateTime asked = this.requests.stream()
				.filter(request -> request.kind() == version.kind())
				.findFirst()
				.map(request -> LocalDateTime.ofInstant(request.askedAt(), this.plans.zone()))
				.orElse(null);
			return new WaitingPlan(about(version.planId(), left),
					left.dates()
						.stream()
						.map(date -> new WaitingDay(date, left.type(date),
								Origin.waiting(this.plans.saved(), date, version.planId())
									.stream()
									.map(origin -> new WaitingSession(origin, stays(date, origin.session(), asked)))
									.toList()))
						.toList());
		}

		private static boolean stays(LocalDate date, PlannedSession session, LocalDateTime asked) {
			return asked != null && date.equals(asked.toLocalDate()) && date.atTime(session.start()).isBefore(asked);
		}

		/** A plan that was saved shows, also when the end of its request could not be saved. */
		private Stream<PlanRequest> withoutPlan() {
			Set<String> plans = this.plans.saved().stream().map(TrainingPlanVersion::planId).collect(Collectors.toSet());
			return this.requests.stream().filter(request -> !plans.contains(request.id()));
		}

		private List<Outcome> outcomes() {
			return withoutPlan()
				.filter(request -> request.end() != null && request.end() != End.written && request.end() != End.erased)
				.filter(request -> request.askedOn().equals(today()))
				.map(request -> new Outcome(request, words(request.ruleId())))
				.toList();
		}

		/** Also of a rule that was removed since. */
		private String words(String ruleId) {
			return this.rules.stream()
				.filter(version -> version.ruleId().equals(ruleId) && version.action() == RuleVersion.Action.version)
				.reduce((_, later) -> later)
				.map(version -> version.rule().words())
				.orElse(null);
		}

		private List<Served> served(List<Day> days, List<ConfirmedPlan> confirmed, List<WaitingPlan> waiting) {
			Map<Aim, Named> known = this.aims.known().stream().collect(Collectors.toMap(Named::aim, Function.identity()));
			Set<Aim> aims = new LinkedHashSet<>();
			this.aims.active().forEach(named -> aims.add(named.aim()));
			Stream
				.of(days.stream().flatMap(day -> day.sessions().stream()).map(Origin::session),
						waiting.stream()
							.flatMap(plan -> plan.days().stream())
							.flatMap(day -> day.sessions().stream())
							.map(session -> session.origin().session()),
						confirmed.stream().map(ConfirmedPlan::before).filter(Objects::nonNull).flatMap(Collection::stream))
				.flatMap(sessions -> sessions)
				.forEach(session -> aims.add(session.aim()));
			Stream.concat(confirmed.stream().map(ConfirmedPlan::about), waiting.stream().map(WaitingPlan::about))
				.forEach(about -> aims.addAll(about.written().aims()));
			return aims.stream().map(aim -> new Served(aim, known.get(aim))).toList();
		}

	}

}
