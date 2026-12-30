package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A number the owner typed for a goal of their own, one record per change of it (R131).
 *
 * @param value null for a removal
 */
public record TypedNumber(String id, String after, String entryId, String goalId, LocalDate date, Double value,
		boolean removed, Instant madeAt, String author, Instant savedAt) implements Entry {

	@Override
	public String of() {
		return this.goalId;
	}

}
