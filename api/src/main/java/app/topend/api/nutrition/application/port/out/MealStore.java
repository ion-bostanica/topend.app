package app.topend.api.nutrition.application.port.out;

import java.time.Instant;

import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface MealStore {

	/** Appends the meal's current version to its history and makes it the latest. */
	Mono<Meal> save(Meal meal);

	Mono<Meal> findById(String id);

	/** Latest versions, not deleted, of meals with a proposal, eaten in [from, to). */
	Flux<Meal> findLive(Instant from, Instant to);

	/** Latest versions, not deleted, of every meal with a proposal. */
	Flux<Meal> findAllLive();

	Flux<MealVersion> versions(String mealId);

}
