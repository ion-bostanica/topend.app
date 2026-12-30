package app.topend.api.goals.adapter.out.care;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.goals.application.port.out.PlansSeen;
import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.PlanSeen;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Source;
import app.topend.api.goals.domain.StopReason;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Whether a plan or routine was done on a day, from the marks and uses of care (R131). */
@Component
public class PlanValues implements ValueSource, PlansSeen {

	private final DaysUseCase days;

	private final PlansUseCase plans;

	public PlanValues(DaysUseCase days, PlansUseCase plans) {
		this.days = days;
		this.plans = plans;
	}

	@Override
	public Source source() {
		return Source.plans;
	}

	@Override
	public Mono<List<PlanSeen>> plans() {
		return this.plans.known()
			.map(known -> known.stream()
				.filter(plan -> plan.state() != KnownPlan.State.removed)
				.map(plan -> new PlanSeen(plan.id(), plan.name(), plan.kind().name(), plan.lastDay(),
						plan.state() == KnownPlan.State.ended))
				.toList());
	}

	@Override
	public Mono<Found> read(Wanted wanted) {
		return Mono.zip(this.plans.known(), this.days.days(wanted.from(), wanted.today())).map(read -> {
			Map<String, KnownPlan> known = read.getT1()
				.stream()
				.collect(Collectors.toMap(KnownPlan::id, Function.identity()));
			Map<Measured, Series> series = new HashMap<>();
			Map<Measured, StopReason> stops = new HashMap<>();
			for (Measured measured : wanted.measured()) {
				KnownPlan plan = known.get(measured.plan());
				if (plan == null || plan.state() == KnownPlan.State.removed) {
					stops.put(measured, StopReason.planRemoved);
					continue;
				}
				if (plan.overOn(wanted.today())) {
					stops.put(measured, StopReason.planEnded);
				}
				series.put(measured, Series.of(values(plan, read.getT2().days())));
			}
			return new Found(new Readings(series, stops, List.of(), read.getT1()
				.stream()
				.collect(Collectors.toMap(KnownPlan::id, KnownPlan::name))), known.isEmpty());
		});
	}

	private static Map<LocalDate, Double> values(KnownPlan plan, List<CareDay> days) {
		Map<LocalDate, Double> values = new HashMap<>();
		days.stream()
			.filter(day -> plan.runsOn(day.date()))
			.forEach(day -> done(plan.id(), day).ifPresent(done -> values.put(day.date(), done ? 1.0 : 0.0)));
		return values;
	}

	/**
	 * Done when every item of the day is; not done when one was skipped or nothing was due; unknown while an
	 * item is not marked (R94). As needed it is done on a day with a use.
	 */
	private static Optional<Boolean> done(String plan, CareDay day) {
		List<CareDay.Item> items = day.items().stream().filter(item -> item.planId().equals(plan)).toList();
		if (items.isEmpty()) {
			return Optional.of(day.asNeeded().stream().anyMatch(each -> each.planId().equals(plan) && !each.uses().isEmpty()));
		}
		if (items.stream().anyMatch(item -> skipped(item.mark()))) {
			return Optional.of(false);
		}
		return items.stream().allMatch(item -> item.mark() != null && item.mark().state() == MarkState.done)
				? Optional.of(true) : Optional.empty();
	}

	/** A routine is skipped as a whole, or by a step once every step is marked. */
	private static boolean skipped(Mark mark) {
		return mark != null && (mark.state() == MarkState.skipped || mark.state() == MarkState.open
				&& !mark.steps().isEmpty() && mark.steps().stream().noneMatch(step -> step.state() == MarkState.open));
	}

}
