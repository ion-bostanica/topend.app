package app.topend.api.nutrition.domain.weight;

import java.time.Instant;
import java.time.LocalDate;

import app.topend.api.device.DeviceRecord;

/**
 * A weigh-in as it was saved, one record per change or removal of it (R129, ADR 0023).
 *
 * @param kg null for a removal
 * @param movedFrom the date this record frees while it takes {@code date}; null when the date stayed
 */
public record WeighIn(String id, String after, LocalDate date, Double kg, LocalDate movedFrom, boolean removed,
		Instant madeAt, String author, Instant savedAt) implements DeviceRecord {

	/** Whether this record, when it is the one that counts on {@code day}, gives that day a weight. */
	boolean weighs(LocalDate day) {
		return !this.removed && this.date.equals(day);
	}

}
