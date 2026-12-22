package app.topend.api.nutrition.adapter.out.ai;

import java.util.List;

import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/** What the model returns: foods, their matched fdcId and quantity. The service computes the nutrients. */
public record ExtractedMeal(
		@JsonPropertyDescription("One entry per distinct food or drink identified on the photo") List<Item> items,
		@JsonPropertyDescription("Overall confidence 0..1 that the photo was interpreted correctly") double confidence) {

	public record Item(
			@JsonPropertyDescription("Short food name") String name,
			@JsonPropertyDescription("fdcId of the best searchFoods candidate; null if none matches") Long fdcId,
			@JsonPropertyDescription("Estimated consumed quantity") double quantity,
			@JsonPropertyDescription("g for solids, ml for liquids") String unit,
			@JsonPropertyDescription("true for drinks and liquid foods") boolean liquid,
			@JsonPropertyDescription("Confidence 0..1 for this item") double confidence) {
	}

}
