package app.topend.api.goals.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.OptionalDouble;

import app.topend.api.goals.domain.Standing.State;

/**
 * A goal's measure and every line it had, oldest first. A changed target or deadline adds a line from
 * that day and the current value; the earlier ones stay as they were (R135).
 */
public record Goal(Measure measure, List<Line> lines) {

	/** Keeps a value that lies exactly on a limit on it, whatever the sums before it lost. */
	static final double TINY = 1e-6;

	private static final int MONTH = 28;

	private static final int RECENT = 14;

	private static final int TYPED_DAYS = 30;

	public Goal {
		if (lines.isEmpty()) {
			throw new IllegalArgumentException("a goal needs a line");
		}
		List<Line> inOrder = new ArrayList<>();
		lines.stream()
			.sorted(Comparator.comparing(Line::from))
			.forEach(line -> inOrder.add(inOrder.isEmpty() ? line : line.after(inOrder.getLast())));
		lines = List.copyOf(inOrder);
	}

	/** The line in force on {@code day}; before the first one, the first. */
	public Line lineOn(LocalDate day) {
		return this.lines.stream()
			.filter(line -> !line.from().isAfter(day))
			.reduce((earlier, later) -> later)
			.orElse(this.lines.getFirst());
	}

	/** The goal with a new line from {@code day}, which starts at {@code current}, see {@link #current}. */
	public Goal changed(LocalDate day, double current, double target, LocalDate end, Double keep) {
		List<Line> all = new ArrayList<>(this.lines);
		all.add(new Line(day, current, target, end, keep));
		return new Goal(this.measure, all);
	}

	/** The value a line made on {@code day} starts at (R132); empty when the owner has to type it. */
	public static OptionalDouble current(Measure measure, Series series, LocalDate day) {
		return series.average(measure, counted(measure, series, day, day));
	}

	/**
	 * Judges the line in force on {@code today} (R132, R133, R134). Once its last day is over the days up
	 * to it decide, whatever became of the source since, as long as there are enough of them (R142).
	 *
	 * @param stop why the source gives nothing new (R142), or null
	 */
	public Standing judge(Series series, LocalDate today, StopReason stop) {
		Line line = lineOn(today);
		boolean over = line.end().isBefore(today);
		LocalDate until = over ? line.end() : today;
		List<LocalDate> days = counted(this.measure, series, until, today);
		double asked = days.stream().mapToDouble(line::on).average().orElse(line.on(until));
		double margin = line.margin(this.measure);
		OptionalDouble average = series.average(this.measure, days);
		if (average.isEmpty()) {
			return new Standing(stop == null ? State.notEnoughData : State.stopped, stop, null, asked, null, margin,
					until, days, null, null);
		}
		double now = average.getAsDouble();
		double gap = line.keeps() ? -Math.abs(now - line.target()) : (now - asked) * line.direction();
		Double moved = moved(series, line, until, today);
		Double pace = moved == null ? null : line.change() * MONTH / line.length();
		boolean enough = enough(series, days, until, today);
		boolean decided = over && enough;
		State state;
		if (decided) {
			state = reachedAtTheEnd(line, now, asked, gap, margin) ? State.reached : State.notReached;
		}
		else if (stop != null) {
			state = State.stopped;
		}
		else if (!enough) {
			state = State.notEnoughData;
		}
		else {
			state = running(line, now, gap, margin);
			boolean behind = state == State.atRisk || state == State.offTrack;
			if (behind && moved != null && moved < pace / 4 - TINY) {
				state = State.stalled;
			}
		}
		return new Standing(state, decided ? null : stop, now, asked, gap, margin, until, days, moved, pace);
	}

	/** The days whose values make up the current value: of a typed number only its latest entry. */
	private static List<LocalDate> counted(Measure measure, Series series, LocalDate until, LocalDate today) {
		if (measure == Measure.typed) {
			LocalDate last = series.values().floorKey(until);
			return last == null ? List.of() : List.of(last);
		}
		return series.settledDays(measure, until, measure.span(), today);
	}

	private boolean enough(Series series, List<LocalDate> days, LocalDate until, LocalDate today) {
		if (this.measure == Measure.typed) {
			return ChronoUnit.DAYS.between(days.getLast(), until) <= TYPED_DAYS;
		}
		return series.settledDays(this.measure, until, RECENT, today).size() >= this.measure.needed();
	}

	private static State running(Line line, double now, double gap, double margin) {
		if (!line.keeps()) {
			if (atTarget(line, now)) {
				return State.reachedEarly;
			}
			if (gap > margin + TINY) {
				return State.ahead;
			}
		}
		if (gap >= -margin - TINY) {
			return State.onTrack;
		}
		return gap >= -2 * margin - TINY ? State.atRisk : State.offTrack;
	}

	/** An average is held against the line over the same days, a typed number against the target itself. */
	private boolean reachedAtTheEnd(Line line, double now, double asked, double gap, double margin) {
		if (line.keeps()) {
			return gap >= -margin - TINY;
		}
		return this.measure == Measure.typed ? atTarget(line, now)
				: asRead(now).subtract(asRead(asked)).signum() * line.direction() >= 0;
	}

	private static boolean atTarget(Line line, double now) {
		return (now - line.target()) * line.direction() >= -TINY;
	}

	private BigDecimal asRead(double value) {
		return BigDecimal.valueOf(value).setScale(this.measure.decimals(), RoundingMode.HALF_UP);
	}

	/**
	 * Null where nothing can stall: a kept or typed number, a line with nothing left to go or younger than
	 * 28 days, no earlier value.
	 */
	private Double moved(Series series, Line line, LocalDate until, LocalDate today) {
		if (line.keeps() || line.change() == 0 || this.measure == Measure.typed
				|| ChronoUnit.DAYS.between(line.from(), until) < MONTH) {
			return null;
		}
		OptionalDouble now = series.average(this.measure, series.settledDays(this.measure, until, RECENT, today));
		OptionalDouble before = series.average(this.measure,
				series.settledDays(this.measure, until.minusDays(MONTH), RECENT, today));
		return now.isEmpty() || before.isEmpty() ? null
				: (Double) ((now.getAsDouble() - before.getAsDouble()) * line.direction());
	}

}
