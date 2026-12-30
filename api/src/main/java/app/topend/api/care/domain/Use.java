package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

import app.topend.api.device.DeviceRecord;

/**
 * A logged use of an as-needed plan or routine, one record per change of it (R93).
 *
 * @param useId the same for every change of one use
 * @param amount null for a routine, like {@code unit}
 */
public record Use(String id, String after, String useId, String planId, String versionId, LocalDate date,
		LocalTime time, Double amount, String unit, boolean removed, Instant madeAt, String author,
		Instant savedAt) implements DeviceRecord {

	/** Every use as it stands now, without the removed ones, in the order of their day and time. */
	public static List<Use> standing(Collection<Use> records) {
		return records.stream()
			.collect(Collectors.groupingBy(Use::useId))
			.values()
			.stream()
			.map(DeviceRecord::counting)
			.flatMap(Optional::stream)
			.filter(use -> !use.removed())
			.sorted(Comparator.comparing(Use::date).thenComparing(Use::time).thenComparing(Use::useId))
			.toList();
	}

}
