package app.topend.api.nutrition.domain;

import java.time.Instant;
import java.util.List;

/**
 * The latest version of a confirmed meal (R13, R85). Every change makes the next version;
 * {@link #snapshot()} is what the append-only version history keeps.
 */
public record Meal(String id, String proposalId, MealProposal.Source source, String author, Instant eatenAt,
		int version, List<ConsumptionProposal.Item> items, Totals totals, AiError aiError, Instant createdAt,
		Instant changedAt, boolean deleted) {

	public static Meal confirm(String id, MealProposal proposal, Instant eatenAt, List<ConsumptionProposal.Item> items,
			String author, Instant now) {
		Totals totals = Totals.of(items);
		return new Meal(id, proposal.id(), proposal.source(), author, eatenAt, 1, List.copyOf(items), totals,
				AiError.between(proposal.totals(), totals), now, null, false);
	}

	public Meal correct(Instant newEatenAt, List<ConsumptionProposal.Item> newItems, Totals proposed, String by,
			Instant now) {
		Totals newTotals = Totals.of(newItems);
		return new Meal(id, proposalId, source, by, newEatenAt, version + 1, List.copyOf(newItems), newTotals,
				AiError.between(proposed, newTotals), createdAt, now, false);
	}

	public Meal delete(String by, Instant now) {
		return new Meal(id, proposalId, source, by, eatenAt, version + 1, items, totals, aiError, createdAt, now, true);
	}

	public MealVersion snapshot() {
		return new MealVersion(id + ":" + version, id, version, proposalId, source, author, eatenAt, items, totals,
				aiError, deleted, changedAt == null ? createdAt : changedAt);
	}

	/** Energy and macro totals of a list of items, rounded to 0.01. */
	public record Totals(double kcal, double proteinG, double carbsG, double fatG) {

		public static final Totals ZERO = new Totals(0, 0, 0, 0);

		public static Totals of(List<ConsumptionProposal.Item> items) {
			double kcal = 0;
			double protein = 0;
			double carbs = 0;
			double fat = 0;
			for (ConsumptionProposal.Item item : items) {
				kcal += item.kcal();
				if (item.macros() != null) {
					protein += item.macros().proteinG();
					carbs += item.macros().carbs() == null ? 0 : item.macros().carbs().totalG();
					fat += item.macros().fat() == null ? 0 : item.macros().fat().totalG();
				}
			}
			return new Totals(round(kcal), round(protein), round(carbs), round(fat));
		}

		public Totals plus(Totals other) {
			return new Totals(round(kcal + other.kcal), round(proteinG + other.proteinG), round(carbsG + other.carbsG),
					round(fatG + other.fatG));
		}

		static double round(double value) {
			return Math.round(value * 100) / 100.0;
		}

	}

}
