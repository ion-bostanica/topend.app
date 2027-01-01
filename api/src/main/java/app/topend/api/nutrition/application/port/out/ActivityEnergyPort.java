package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;
import java.util.Map;

import app.topend.api.nutrition.domain.targets.DayTarget;
import reactor.core.publisher.Mono;

/** The training energy that was recorded; what is planned for a day type stands in the settings (R87). */
public interface ActivityEnergyPort {

	/** The days between, both included; a day of which nothing is known may be left out. */
	Mono<Map<LocalDate, DayTarget.Recorded>> recordedBetween(LocalDate from, LocalDate to);

}
