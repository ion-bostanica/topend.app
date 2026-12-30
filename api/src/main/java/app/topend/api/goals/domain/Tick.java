package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;

/** A day the owner ticked, or with {@code removed} cleared; a habit has one tick a day (R140). */
public record Tick(String id, String after, String habitId, LocalDate date, boolean removed, Instant madeAt,
		String author, Instant savedAt) implements Entry {

	@Override
	public String of() {
		return this.habitId;
	}

	@Override
	public String entryId() {
		return this.habitId + " " + this.date;
	}

}
