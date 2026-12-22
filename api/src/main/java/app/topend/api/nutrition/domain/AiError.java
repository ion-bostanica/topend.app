package app.topend.api.nutrition.domain;

import java.util.List;

/**
 * How far the AI proposal was from the meal's latest version: proposal minus meal, so a
 * negative value means the AI was under (R81, AE2: 620 proposed, 800 eaten = -180 kcal).
 */
public record AiError(double kcal, double proteinG, double carbsG, double fatG) {

	public static AiError between(Meal.Totals proposed, Meal.Totals confirmed) {
		return new AiError(Meal.Totals.round(proposed.kcal() - confirmed.kcal()),
				Meal.Totals.round(proposed.proteinG() - confirmed.proteinG()),
				Meal.Totals.round(proposed.carbsG() - confirmed.carbsG()),
				Meal.Totals.round(proposed.fatG() - confirmed.fatG()));
	}

	/** Running average over a set of meals, with the number of meals behind it. */
	public record Average(long count, double meanKcal, double meanAbsKcal) {

		public static Average of(List<AiError> errors) {
			if (errors.isEmpty()) {
				return new Average(0, 0, 0);
			}
			double sum = 0;
			double abs = 0;
			for (AiError error : errors) {
				sum += error.kcal();
				abs += Math.abs(error.kcal());
			}
			return new Average(errors.size(), Meal.Totals.round(sum / errors.size()),
					Meal.Totals.round(abs / errors.size()));
		}

	}

	/** Photo and typed meals are averaged apart (decision 35). */
	public record Averages(Average photo, Average typed) {

	}

}
