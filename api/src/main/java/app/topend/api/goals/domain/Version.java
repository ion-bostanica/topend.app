package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Collectors;

/** One saved record of a goal or habit, never changed afterwards (ADR 0017). */
public interface Version {

	enum Action {

		version, end, removal

	}

	/** How the owner ended it (R136). */
	enum Reason {

		finished, stopped

	}

	/**
	 * Who saves a record, when, and under which ids.
	 *
	 * @param of the id of the goal or habit
	 * @param savedOn the owner's local date
	 */
	record Stamp(String id, String of, LocalDate savedOn, String author, Instant savedAt) {
	}

	String id();

	/** The id of the goal or habit. */
	String of();

	Action action();

	LocalDate savedOn();

	Instant savedAt();

	/** The records of each goal or habit that was not removed, in the order they were first saved. */
	static <V extends Version> List<List<V>> kept(List<V> saved) {
		return saved.stream()
			.collect(Collectors.groupingBy(Version::of, LinkedHashMap::new, Collectors.toList()))
			.values()
			.stream()
			.filter(records -> records.stream().noneMatch(record -> record.action() == Action.removal))
			.filter(records -> records.stream().anyMatch(record -> record.action() == Action.version))
			.toList();
	}

}
