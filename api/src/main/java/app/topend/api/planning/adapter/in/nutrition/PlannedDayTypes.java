package app.topend.api.planning.adapter.in.nutrition;

import java.time.LocalDate;
import java.util.Map;
import java.util.stream.Collectors;

import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.planning.application.port.out.TrainingPlanStore;
import app.topend.api.planning.domain.Confirmed;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Hands nutrition the day types of the confirmed plans, from the store alone (R181, ADR 0028). */
@Component
public class PlannedDayTypes implements PlannedDayTypePort {

	private final TrainingPlanStore plans;

	public PlannedDayTypes(TrainingPlanStore plans) {
		this.plans = plans;
	}

	@Override
	public Mono<Map<LocalDate, DayType>> plannedBetween(LocalDate from, LocalDate to) {
		return this.plans.setting(from, to)
			.collectList()
			.map(saved -> Confirmed.of(saved).days())
			.map(days -> days.dates()
				.stream()
				.filter(date -> !date.isBefore(from) && !date.isAfter(to))
				.collect(Collectors.toMap(date -> date, date -> DayType.valueOf(days.type(date).name()))));
	}

}
