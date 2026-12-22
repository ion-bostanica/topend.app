package app.topend.api.nutrition.adapter.out.fdc;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * One FDC search hit as the model sees it: id, description and only the per-100 g/ml
 * nutrients the proposal uses (see {@link FdcNutrient}), keyed by {@link FdcNutrient#key()}.
 */
public record FoodCandidate(long fdcId, String description, Map<String, Double> per100) {

	public static FoodCandidate from(FdcClient.FoodSearchResult result) {
		Map<String, Double> per100 = new LinkedHashMap<>();
		List<FdcClient.FoodNutrient> nutrients = result.foodNutrients() == null ? List.of() : result.foodNutrients();
		for (FdcNutrient nutrient : FdcNutrient.values()) {
			firstValue(nutrients, nutrient).ifPresent(value -> per100.put(nutrient.key(), value));
		}
		return new FoodCandidate(result.fdcId(), result.description(), per100);
	}

	private static Optional<Double> firstValue(List<FdcClient.FoodNutrient> nutrients, FdcNutrient nutrient) {
		for (Long id : nutrient.fdcIds()) {
			for (FdcClient.FoodNutrient n : nutrients) {
				if (n.nutrientId() == id) {
					return Optional.of(n.value());
				}
			}
		}
		return Optional.empty();
	}

	/** Total of one nutrient for the given quantity in g or ml: per100 × quantity / 100; 0 when FDC has no value. */
	public double totalFor(FdcNutrient nutrient, double quantity) {
		Double value = per100.get(nutrient.key());
		return value == null ? 0 : Math.round(value * quantity) / 100.0;
	}

	public boolean has(FdcNutrient nutrient) {
		return per100.containsKey(nutrient.key());
	}

}
