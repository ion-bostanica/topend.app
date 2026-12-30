package app.topend.api.device;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * An entry as one device saved it, never changed afterwards (ADR 0017). It names in {@code after} the
 * device's previous record of the same thing.
 */
public interface DeviceRecord {

	String id();

	String after();

	Instant madeAt();

	Instant savedAt();

	/**
	 * The one of a thing's records that counts: never one that another names, whenever it
	 * arrived; of the rest the one made last, and of two made at the same time the one saved last.
	 */
	static <R extends DeviceRecord> Optional<R> counting(List<R> records) {
		Set<String> replaced = records.stream()
			.map(DeviceRecord::after)
			.filter(Objects::nonNull)
			.collect(Collectors.toSet());
		return records.stream()
			.filter(record -> !replaced.contains(record.id()))
			.max(Comparator.comparing(DeviceRecord::madeAt)
				.thenComparing(DeviceRecord::savedAt)
				.thenComparing(DeviceRecord::id));
	}

	/** The service's clock minus the age the device sent, never ahead of {@code now}. */
	static Instant made(Instant now, Long ageMs) {
		return ageMs == null || ageMs < 0 ? now : now.minusMillis(ageMs);
	}

}
