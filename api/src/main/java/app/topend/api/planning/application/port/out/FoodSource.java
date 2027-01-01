package app.topend.api.planning.application.port.out;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.planning.domain.Fixed;
import app.topend.api.planning.domain.Food;
import app.topend.api.planning.domain.Weighed;
import reactor.core.publisher.Mono;

/** What nutrition knows of the owner's days, without a meal, a food or the body data of the profile (R163). */
public interface FoodSource {

	/** Each day between, both included, oldest first. */
	Mono<List<Food>> food(LocalDate from, LocalDate to, ZoneId zone);

	/** The weights between, both days included, oldest first. */
	Mono<List<Weighed>> weighIns(LocalDate from, LocalDate to);

	Mono<Fixed> fixed();

}
