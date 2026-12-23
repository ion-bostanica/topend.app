package app.topend.api.nutrition.application.port.out;

import java.time.Instant;

import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface MealStore {

	/**
	 * Makes this version the latest and keeps it in the history. Empty, with nothing stored, when another
	 * write already took this version of this meal.
	 */
	Mono<Meal> save(Meal meal);

	/** Puts this latest version into the history when a write that failed half-way left it out. */
	Mono<Void> completeHistory(Meal latest);

	Mono<Meal> findById(String id);

	/** Latest versions, not deleted, of meals with a proposal, eaten in [from, to). */
	Flux<Meal> findLive(Instant from, Instant to);

	/** Latest versions, not deleted, of every meal with a proposal. */
	Flux<Meal> findAllLive();

	Flux<MealVersion> versions(String mealId);

}
