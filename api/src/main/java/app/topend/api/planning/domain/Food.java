package app.topend.api.planning.domain;

import java.time.LocalDate;

/**
 * What was eaten on a day beside its target, as sums; no meal and no food is in it.
 *
 * @param eaten null for a day without a meal
 */
public record Food(LocalDate date, DayType type, Sum eaten, Sum target) {

	public record Sum(double kcal, double proteinG, double carbsG, double fatG) {
	}

}
