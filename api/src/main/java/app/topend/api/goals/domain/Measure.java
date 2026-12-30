package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

/**
 * What a goal or habit is measured in (R131, R44). Its smallest useful step sets the least margin of a
 * goal (R132); its decimals are those the owner reads, and a deadline is judged on them.
 */
public enum Measure {

	weight(0.5, 1, Today.counts),

	energy(100, 0, Today.waits),

	/** Energy over (positive) or under the day's target. */
	energyBalance(100, 0, Today.waits),

	protein(5, 0, Today.waits),

	carbs(10, 0, Today.waits),

	fat(5, 0, Today.waits),

	/** Minutes asleep. */
	sleep(10, 0, Today.counts),

	/** Minutes after noon, see {@link #bedtimeOf}. */
	bedtime(10, 0, Today.counts),

	/** Minutes after midnight. */
	wakeTime(10, 0, Today.counts),

	sleepScore(3, 0, Today.counts),

	naps(5, 0, Today.grows),

	heartRateVariability(2, 0, Today.counts),

	restingHeartRate(1, 0, Today.counts),

	bodyBattery(3, 0, Today.counts),

	trainingSessions(0.5, 1, Today.grows),

	trainingMinutes(10, 1, Today.grows),

	trainingKm(1, 1, Today.grows),

	trainingKcal(100, 1, Today.grows),

	trainingLoad(10, 1, Today.grows),

	/** 1 on a day the plan or routine was done, 0 on one it was skipped or not due, no value unmarked. */
	plan(0.5, 1, Today.grows),

	/** A number of the owner's own. */
	typed(0, 1, Today.counts),

	/** 1 on a day the owner ticked; only for habits (R140). */
	tick(0, 0, Today.grows);

	/** What a value of the running day is worth. */
	enum Today {

		/** It is final. */
		counts,

		/** It can still rise: it can reach a habit's number, and is in no average yet. */
		grows,

		/** It counts from the next day on. */
		waits

	}

	private static final int NOON = 12 * 60;

	private static final int DAY = 24 * 60;

	private final double step;

	private final int decimals;

	private final Today today;

	Measure(double step, int decimals, Today today) {
		this.step = step;
		this.decimals = decimals;
		this.today = today;
	}

	public double step() {
		return this.step;
	}

	public int decimals() {
		return this.decimals;
	}

	Today today() {
		return this.today;
	}

	boolean training() {
		return switch (this) {
			case trainingSessions, trainingMinutes, trainingKm, trainingKcal, trainingLoad -> true;
			default -> false;
		};
	}

	/** Whether a goal on it asks for an amount a week, from a series of amounts a day. */
	public boolean weekly() {
		return training() || this == plan;
	}

	public Source source() {
		return switch (this) {
			case weight -> Source.weighIns;
			case energy, energyBalance, protein, carbs, fat -> Source.meals;
			case plan -> Source.plans;
			case typed, tick -> Source.own;
			default -> Source.watch;
		};
	}

	/** The days up to {@code until} that a goal looks at; none for a typed number, whose latest entry counts. */
	public List<LocalDate> lookedAt(LocalDate until) {
		return this == typed ? List.of() : until.minusDays(span() - 1L).datesUntil(until.plusDays(1)).toList();
	}

	/** How many of the last days a goal's average covers. */
	public int span() {
		return training() ? 28 : 14;
	}

	/** How many of the last 14 days need a value before a goal is judged; for a typed number, one entry. */
	public int needed() {
		return switch (this) {
			case weight -> 3;
			case typed -> 1;
			default -> 7;
		};
	}

	/** A bedtime as minutes from noon to noon, so 23:50 and 00:10 lie 20 minutes apart. */
	public static double bedtimeOf(LocalTime time) {
		return Math.floorMod(time.getHour() * 60 + time.getMinute() - NOON, DAY);
	}

	/** The clock time of a bedtime or an average of bedtimes, to the minute. */
	public static LocalTime clockOf(double bedtime) {
		return LocalTime.MIDNIGHT.plusMinutes(Math.floorMod(Math.round(bedtime) + NOON, DAY));
	}

}
