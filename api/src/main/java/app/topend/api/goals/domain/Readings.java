package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/**
 * What the sources gave for one screen.
 *
 * @param series the values of each measure that was asked for
 * @param stops why a measure's source gives nothing new (R142); none for a source that goes on
 * @param recorded every session the watch recorded in the days read
 * @param planNames the names of the plans and routines by their id, removed ones too
 */
public record Readings(Map<Measured, Series> series, Map<Measured, StopReason> stops, List<Recorded> recorded,
		Map<String, String> planNames) {

	public static final Readings NOTHING = new Readings(Map.of(), Map.of(), List.of(), Map.of());

	public static Readings of(Map<Measured, Series> series, Map<Measured, StopReason> stops) {
		return new Readings(series, stops, List.of(), Map.of());
	}

	/** This together with what another source gave. */
	public Readings and(Readings other) {
		return new Readings(both(this.series, other.series), both(this.stops, other.stops),
				Stream.concat(this.recorded.stream(), other.recorded.stream()).toList(),
				both(this.planNames, other.planNames));
	}

	private static <K, V> Map<K, V> both(Map<K, V> one, Map<K, V> other) {
		Map<K, V> all = new HashMap<>(one);
		all.putAll(other);
		return all;
	}

	/** The values of {@code measured}; none when its source gave none. */
	public Series of(Measured measured) {
		return this.series.getOrDefault(measured, Series.of(Map.of()));
	}

	public StopReason stop(Measured measured) {
		return this.stops.get(measured);
	}

	/** The name of the plan or routine {@code measured} is about, or null. */
	public String planName(Measured measured) {
		return measured.plan() == null ? null : this.planNames.get(measured.plan());
	}

	/** The recorded sessions a habit on training counts, from {@code from} on. */
	public List<Recorded> recorded(Measured measured, LocalDate from) {
		return this.recorded.stream()
			.filter(session -> measured.isOfKind(session.kind()) && !session.date().isBefore(from))
			.toList();
	}

}
