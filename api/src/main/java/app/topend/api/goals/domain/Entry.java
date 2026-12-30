package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import app.topend.api.device.DeviceRecord;

/** A record the owner made by hand for a goal or habit: a typed number, a tick or a session. */
public interface Entry extends DeviceRecord {

	/** The id of the goal or habit. */
	String of();

	/** The same for every change of one entry. */
	String entryId();

	LocalDate date();

	boolean removed();

	/**
	 * Every entry as it stands now, without the removed ones. One that a device names in {@code after}
	 * never counts, also when it arrives later than the record that replaced it.
	 */
	static <E extends Entry> List<E> standing(List<E> records) {
		Set<String> replaced = records.stream()
			.map(DeviceRecord::after)
			.filter(Objects::nonNull)
			.collect(Collectors.toSet());
		return records.stream()
			.collect(Collectors.groupingBy(Entry::entryId))
			.values()
			.stream()
			.map(DeviceRecord::counting)
			.flatMap(Optional::stream)
			.filter(entry -> !entry.removed() && !replaced.contains(entry.id()))
			.toList();
	}

}
