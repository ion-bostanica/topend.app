package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Objects;
import java.util.OptionalDouble;
import java.util.Set;
import java.util.TreeMap;

/**
 * The saved values of one measure by local day; a day without a value is unknown.
 *
 * @param unfinished past days whose amount can still rise, such as a day the watch has not finished
 * sending that already has a session added by hand
 */
public record Series(NavigableMap<LocalDate, Double> values, Set<LocalDate> unfinished) {

	public Series {
		values = Collections.unmodifiableNavigableMap(new TreeMap<>(values));
		unfinished = Set.copyOf(unfinished);
	}

	public static Series of(Map<LocalDate, Double> values) {
		return new Series(new TreeMap<>(values), Set.of());
	}

	/**
	 * This with the amounts of sessions added by hand (R141). A day the source did not cover then has an
	 * amount that can still rise.
	 */
	public Series with(Map<LocalDate, Double> added) {
		Map<LocalDate, Double> all = new TreeMap<>(this.values);
		added.forEach((day, amount) -> all.merge(day, amount, Double::sum));
		Set<LocalDate> open = new HashSet<>(this.unfinished);
		added.keySet().stream().filter(day -> !this.values.containsKey(day)).forEach(open::add);
		return new Series(new TreeMap<>(all), open);
	}

	/** The final values from {@code from} to {@code today}, which are those an average can use. */
	public NavigableMap<LocalDate, Double> finalValues(Measure measure, LocalDate from, LocalDate today) {
		NavigableMap<LocalDate, Double> settled = new TreeMap<>(this.values);
		settled.keySet().removeIf(day -> day.isBefore(from) || settled(measure, day, today) == null);
		return settled;
	}

	/** The value of a day that is final, else null: averages use no other. */
	Double settled(Measure measure, LocalDate day, LocalDate today) {
		boolean open = !day.isBefore(today) && measure.today() != Measure.Today.counts;
		return open || day.isAfter(today) || this.unfinished.contains(day) ? null : this.values.get(day);
	}

	/** The days with a final value among the {@code length} days up to {@code last}. */
	List<LocalDate> settledDays(Measure measure, LocalDate last, int length, LocalDate today) {
		return last.minusDays(length - 1L)
			.datesUntil(last.plusDays(1))
			.filter(day -> settled(measure, day, today) != null)
			.toList();
	}

	/** The average of {@code days}, as an amount a week where the measure is one. */
	OptionalDouble average(Measure measure, List<LocalDate> days) {
		OptionalDouble mean = days.stream().map(this.values::get).filter(Objects::nonNull).mapToDouble(v -> v).average();
		return mean.isPresent() && measure.weekly() ? OptionalDouble.of(mean.getAsDouble() * 7) : mean;
	}

}
