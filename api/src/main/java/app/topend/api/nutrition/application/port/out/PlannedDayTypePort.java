package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;
import java.util.Map;

import app.topend.api.nutrition.domain.targets.DayType;
import reactor.core.publisher.Mono;

/** The day types of confirmed plans; any other day follows the week in the settings (R181). */
public interface PlannedDayTypePort {

	PlannedDayTypePort NOTHING_PLANNED = (from, to) -> Mono.just(Map.of());

	/** The days between, both included; a day without a plan is left out. */
	Mono<Map<LocalDate, DayType>> plannedBetween(LocalDate from, LocalDate to);

}
