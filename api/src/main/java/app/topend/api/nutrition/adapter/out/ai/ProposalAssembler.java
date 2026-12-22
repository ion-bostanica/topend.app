package app.topend.api.nutrition.adapter.out.ai;

import java.util.List;
import java.util.Optional;

import app.topend.api.nutrition.adapter.out.fdc.FdcNutrient;
import app.topend.api.nutrition.adapter.out.fdc.FoodCandidate;
import app.topend.api.nutrition.adapter.out.fdc.FoodSearchTool;
import app.topend.api.nutrition.domain.ConsumptionProposal;

/**
 * Turns the model's picks into the public proposal: totals = per-100 g/ml value × quantity / 100,
 * from the candidate the tool returned for that fdcId. An item without a returned candidate
 * gets fdcId null and zero nutrients (FR-NUT-2: the owner fixes it). What is measured in ml is liquid.
 */
final class ProposalAssembler {

	private static final String MILLILITRES = "ml";

	private ProposalAssembler() {
	}

	static ConsumptionProposal assemble(ExtractedMeal meal, FoodSearchTool tool) {
		List<ExtractedMeal.Item> items = meal.items() == null ? List.of() : meal.items();
		return new ConsumptionProposal(items.stream().map(item -> item(item, tool.candidate(item.fdcId()))).toList(),
				meal.confidence());
	}

	private static ConsumptionProposal.Item item(ExtractedMeal.Item item, Optional<FoodCandidate> match) {
		double q = item.quantity();
		FoodCandidate food = match.orElse(null);
		ConsumptionProposal.Macros macros = new ConsumptionProposal.Macros(
				new ConsumptionProposal.Fat(total(food, FdcNutrient.FAT, q), total(food, FdcNutrient.SATURATED_FAT, q),
						total(food, FdcNutrient.MONO_FAT, q), total(food, FdcNutrient.POLY_FAT, q)),
				new ConsumptionProposal.Carbs(total(food, FdcNutrient.CARBS, q), total(food, FdcNutrient.SUGARS, q),
						total(food, FdcNutrient.FIBER, q), total(food, FdcNutrient.STARCH, q)),
				total(food, FdcNutrient.PROTEIN, q));
		List<ConsumptionProposal.Micro> micros = food == null ? List.of()
				: FdcNutrient.MICROS.stream()
					.filter(food::has)
					.map(n -> new ConsumptionProposal.Micro(n.key(), food.totalFor(n, q), n.unit()))
					.toList();
		return new ConsumptionProposal.Item(item.name(), food == null ? null : food.fdcId(), q, item.unit(),
				MILLILITRES.equalsIgnoreCase(item.unit()), total(food, FdcNutrient.KCAL, q), macros, micros, item.confidence());
	}

	private static double total(FoodCandidate food, FdcNutrient nutrient, double quantity) {
		return food == null ? 0 : food.totalFor(nutrient, quantity);
	}

}
