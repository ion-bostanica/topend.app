package app.topend.api.dependency.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import app.topend.api.device.DeviceRecord;

/**
 * A logged use, one record per change of it (R144).
 *
 * @param entryId the same for every change of one use
 * @param at an instant, so that a change of the time zone does not move it (R154)
 * @param amount null where the track had no unit, and for a removal
 */
public record Use(String id, String after, String entryId, String trackId, Instant at, Double amount,
		boolean removed, Instant madeAt, String author, Instant savedAt) implements DeviceRecord {

	/**
	 * Every use as it stands now, newest first, without the removed ones. One that a device names in
	 * {@code after} never counts, also when it arrives later than the record that replaced it.
	 */
	public static List<Use> standing(Collection<Use> records) {
		Set<String> replaced = records.stream()
			.map(DeviceRecord::after)
			.filter(Objects::nonNull)
			.collect(Collectors.toSet());
		return records.stream()
			.collect(Collectors.groupingBy(Use::entryId))
			.values()
			.stream()
			.map(DeviceRecord::counting)
			.flatMap(Optional::stream)
			.filter(use -> !use.removed() && !replaced.contains(use.id()))
			.sorted(Comparator.comparing(Use::at).thenComparing(Use::entryId).reversed())
			.toList();
	}

	LocalDate day(ZoneId zone) {
		return LocalDate.ofInstant(this.at, zone);
	}

	/** One without an amount counts as 1. */
	double counted() {
		return this.amount == null ? 1 : this.amount;
	}

}
