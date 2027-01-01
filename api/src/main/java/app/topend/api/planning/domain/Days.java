package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.SortedMap;
import java.util.TreeMap;
import java.util.function.Predicate;

/**
 * The days a plan covers, in order, each with its sessions by start time. A day without a session is a
 * rest day; a date that is not in it has no plan.
 */
public record Days(SortedMap<LocalDate, List<PlannedSession>> sessions) {

	public static final Days NONE = new Days(new TreeMap<>());

	private static final Comparator<PlannedSession> IN_ORDER = Comparator.comparing(PlannedSession::start)
		.thenComparing(PlannedSession::kind)
		.thenComparing(PlannedSession::minutes);

	public Days {
		SortedMap<LocalDate, List<PlannedSession>> sorted = new TreeMap<>();
		sessions.forEach((date, list) -> sorted.put(date, list.stream().sorted(IN_ORDER).toList()));
		sessions = Collections.unmodifiableSortedMap(sorted);
	}

	public static Days of(Map<LocalDate, List<PlannedSession>> sessions) {
		return new Days(new TreeMap<>(sessions));
	}

	public Collection<LocalDate> dates() {
		return this.sessions.keySet();
	}

	public boolean covers(LocalDate date) {
		return this.sessions.containsKey(date);
	}

	/** The sessions of a date; none also for a date without a plan. */
	public List<PlannedSession> on(LocalDate date) {
		return this.sessions.getOrDefault(date, List.of());
	}

	/** The type of a date, or null for one without a plan. */
	public DayType type(LocalDate date) {
		return covers(date) ? DayType.of(on(date)) : null;
	}

	/** The days from a date on; the ones before it are over. */
	public Days from(LocalDate date) {
		return only(day -> !day.isBefore(date));
	}

	public Days without(Collection<LocalDate> dates) {
		return only(day -> !dates.contains(day));
	}

	/** These days with the others in place of the same dates. */
	public Days with(Days others) {
		SortedMap<LocalDate, List<PlannedSession>> both = new TreeMap<>(this.sessions);
		both.putAll(others.sessions);
		return new Days(both);
	}

	/** These days without the reasons of their sessions. */
	public Days training() {
		SortedMap<LocalDate, List<PlannedSession>> training = new TreeMap<>();
		this.sessions.forEach((date, list) -> training.put(date, list.stream().map(PlannedSession::training).toList()));
		return new Days(training);
	}

	public Days only(Predicate<LocalDate> wanted) {
		SortedMap<LocalDate, List<PlannedSession>> some = new TreeMap<>(this.sessions);
		some.keySet().removeIf(wanted.negate());
		return new Days(some);
	}

}
