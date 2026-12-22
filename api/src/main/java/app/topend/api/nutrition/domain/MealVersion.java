package app.topend.api.nutrition.domain;

import java.time.Instant;
import java.util.List;

/** One saved version of a meal, never changed once written (R85, spec principle P6). */
public record MealVersion(String id, String mealId, int version, String proposalId, MealProposal.Source source,
		String author, Instant eatenAt, List<ConsumptionProposal.Item> items, Meal.Totals totals, AiError aiError,
		boolean deleted, Instant savedAt) {

}
