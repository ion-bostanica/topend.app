package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;

import app.topend.api.nutrition.domain.targets.DayTarget;
import reactor.core.publisher.Mono;

/** The body weight in effect on a date and the date it was taken (R80). */
public interface BodyWeightPort {

	Mono<DayTarget.BodyWeight> weightOn(LocalDate date);

}
