package app.topend.api.nutrition.application.port.in;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.nutrition.domain.AiError;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import reactor.core.publisher.Mono;

public interface ConsumptionUseCase {

	Mono<MealProposal> proposeFromPhoto(byte[] photo, String mimeType, Instant takenAt, String author);

	Mono<MealProposal> proposeFromText(String text, String author);

	Mono<Void> reject(String proposalId);

	Mono<byte[]> photo(String photoId);

	Mono<Meal> confirm(String proposalId, Instant eatenAt, List<ConsumptionProposal.Item> items, String author);

	Mono<Meal> correct(String mealId, Instant eatenAt, List<ConsumptionProposal.Item> items, String author);

	Mono<Void> delete(String mealId, String author);

	Mono<List<Day>> days(LocalDate from, LocalDate to, ZoneId zone);

	Mono<AiError.Averages> aiError();

	record Day(LocalDate date, Meal.Totals totals, List<Meal> meals) {

	}

	/** No proposal, meal or photo with that id. */
	class NotFound extends RuntimeException {

		public NotFound(String what) {
			super(what + " not found");
		}

	}

	/** The proposal was already confirmed or rejected, or the meal is deleted. */
	class Conflict extends RuntimeException {

		public Conflict(String message) {
			super(message);
		}

	}

	/** The AI took longer than the 60 s ceiling (R70). */
	class ProposalTimedOut extends RuntimeException {

		public ProposalTimedOut() {
			super("proposal took longer than 60 s");
		}

	}

}
