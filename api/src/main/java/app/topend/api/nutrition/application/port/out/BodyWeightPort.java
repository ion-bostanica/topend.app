package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;
import java.util.Map;

import app.topend.api.nutrition.domain.targets.DayTarget;
import reactor.core.publisher.Mono;

/** The body weight in effect on each date and the date it was taken (R80). */
public interface BodyWeightPort {

	/** The days between, both included; none when no weight stands. */
	Mono<Map<LocalDate, DayTarget.BodyWeight>> weightsBetween(LocalDate from, LocalDate to);

}
