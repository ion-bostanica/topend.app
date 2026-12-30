package app.topend.api.goals.domain;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;

import app.topend.api.goals.domain.Week.Day;
import app.topend.api.goals.domain.Week.Mark;
import app.topend.api.goals.domain.Week.State;

/**
 * A habit: what it is measured in, the day it was made and every condition it had, oldest first. A
 * changed condition holds from its Monday on, and weeks before it keep the earlier one (R143).
 */
public record Habit(Measure measure, LocalDate made, List<Version> versions) {

	private static final int WEEKS_SHOWN = 5;

	/** A condition and the Monday of the first week it holds for. */
	public record Version(LocalDate monday, Condition condition) {

		public Version {
			if (monday.getDayOfWeek() != DayOfWeek.MONDAY) {
				throw new IllegalArgumentException("a condition starts on a Monday");
			}
		}

	}

	/**
	 * How a habit goes.
	 *
	 * @param weeks the running week and up to four before it, oldest first, none before the habit was made
	 * @param streak the kept weeks in a row
	 * @param stop why the source gives nothing new, to be named in place of a result (R142), or null
	 */
	public record Result(List<Week> weeks, int streak, StopReason stop) {
	}

	public Habit {
		if (versions.isEmpty()) {
			throw new IllegalArgumentException("a habit needs a condition");
		}
		versions = versions.stream().sorted(Comparator.comparing(Version::monday)).toList();
	}

	public static LocalDate mondayOf(LocalDate day) {
		return day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
	}

	/**
	 * Works out every week from the one the habit was made in to the one of {@code today}. A day its
	 * source did not cover is unknown, so a source that stopped makes no week missed.
	 */
	public Result judge(Series series, LocalDate today, StopReason stop) {
		List<Week> weeks = Stream
			.iterate(mondayOf(this.made), monday -> !monday.isAfter(today), monday -> monday.plusWeeks(1))
			.map(monday -> week(monday, series, today))
			.toList();
		return new Result(weeks.subList(Math.max(0, weeks.size() - WEEKS_SHOWN), weeks.size()), streak(weeks), stop);
	}

	/** Kept weeks back to the last missed one; a week that is not decided neither adds nor breaks. */
	private static int streak(List<Week> weeks) {
		int kept = 0;
		for (Week week : weeks.reversed()) {
			if (week.state() == State.missed) {
				break;
			}
			if (week.state() == State.kept) {
				kept++;
			}
		}
		return kept;
	}

	private Condition conditionOf(LocalDate monday) {
		return this.versions.stream()
			.filter(version -> !version.monday().isAfter(monday))
			.reduce((earlier, later) -> later)
			.orElse(this.versions.getFirst())
			.condition();
	}

	private Week week(LocalDate monday, Series series, LocalDate today) {
		Condition condition = conditionOf(monday);
		List<Day> days = monday.datesUntil(monday.plusWeeks(1))
			.map(date -> new Day(date, mark(condition, date, series, today)))
			.toList();
		int unknown = count(days, Mark.unknown);
		return switch (condition) {
			case Condition.OnDays wanted -> {
				int held = count(days, Mark.held);
				int open = count(days, Mark.open);
				State state = state(monday, held >= wanted.days(), held + open + unknown >= wanted.days(), today);
				yield new Week(monday, state, condition, held, wanted.days(), open, days);
			}
			case Condition.WeekTotal wanted -> {
				double done = days.stream()
					.map(day -> amount(day.date(), series, today))
					.filter(amount -> amount != null)
					.mapToDouble(amount -> amount)
					.sum();
				int left = (int) days.stream().filter(day -> !day.date().isBefore(today)).count();
				State state = state(monday, done >= wanted.total() - Goal.TINY, left + unknown > 0, today);
				yield new Week(monday, state, condition, done, wanted.total(), left, days);
			}
		};
	}

	private State state(LocalDate monday, boolean reached, boolean reachable, LocalDate today) {
		if (reached) {
			return State.kept;
		}
		if (!reachable) {
			return monday.equals(mondayOf(this.made)) ? State.notEnoughData : State.missed;
		}
		return monday.equals(mondayOf(today)) ? State.running : State.notEnoughData;
	}

	private Mark mark(Condition condition, LocalDate date, Series series, LocalDate today) {
		Double amount = amount(date, series, today);
		boolean past = date.isBefore(today);
		Mark undecided = past ? Mark.unknown : Mark.open;
		if (amount == null) {
			return undecided;
		}
		boolean canRise = series.unfinished().contains(date) || !past && this.measure.today() == Measure.Today.grows;
		Boolean holds = switch (condition) {
			case Condition.OnDays wanted -> wanted.holds(amount, canRise);
			case Condition.WeekTotal _ when canRise -> amount > 0 && !past ? true : null;
			case Condition.WeekTotal _ -> amount > 0;
		};
		if (holds == null) {
			return undecided;
		}
		return holds ? Mark.held : Mark.failed;
	}

	/** What is saved for a day, or null; a day that is over without a tick was not done (R140). */
	private Double amount(LocalDate date, Series series, LocalDate today) {
		if (date.isAfter(today) || date.equals(today) && this.measure.today() == Measure.Today.waits) {
			return null;
		}
		Double saved = series.values().get(date);
		return saved == null && this.measure == Measure.tick && date.isBefore(today) ? Double.valueOf(0) : saved;
	}

	private static int count(List<Day> days, Mark mark) {
		return (int) days.stream().filter(day -> day.mark() == mark).count();
	}

}
