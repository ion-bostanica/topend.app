package app.topend.api.planning.adapter.out.goals;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalTime;
import java.util.stream.Collectors;

import app.topend.api.goals.domain.Condition;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Standing;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.goals.domain.Week;

/** What a goal or habit asks and how it goes, in words for the AI. */
final class AimWords {

	private AimWords() {
	}

	static String asks(SavedGoal goal) {
		GoalVersion latest = goal.latest();
		Measured measured = goal.measured();
		String each = measured.measure().weekly() ? " a week" : "";
		String target = value(measured, latest.target()) + each;
		if (latest.type() == GoalVersion.Type.keep) {
			return thing(measured) + ", keep " + target + " within " + distance(measured, latest.margin()) + " until "
					+ latest.end();
		}
		return thing(measured) + ", reach " + target + " by " + latest.end() + ", from "
				+ value(measured, goal.lineStart()) + each + " on " + latest.from();
	}

	static String result(SavedGoal goal, Standing standing) {
		Measured measured = goal.measured();
		if (standing.state() == Standing.State.stopped) {
			return stopped(standing.stop());
		}
		String state = switch (standing.state()) {
			case ahead -> "ahead";
			case onTrack -> "on track";
			case atRisk -> "at risk";
			case offTrack -> "off track";
			case stalled -> "stalled";
			case notEnoughData, stopped -> "not enough data";
			case reachedEarly -> "reached before its day";
			case reached -> "reached";
			case notReached -> "not reached";
		};
		return standing.now() == null ? state
				: state + ", now " + value(measured, standing.now()) + ", planned by now "
						+ value(measured, standing.line());
	}

	static String asks(SavedHabit habit, Habit.Result result) {
		Measured measured = habit.measured();
		return thing(measured) + ", " + switch (result.weeks().getLast().condition()) {
			case Condition.WeekTotal wanted -> "at least " + value(measured, wanted.total()) + " a week";
			case Condition.OnDays wanted when measured.measure() == Measure.tick -> "on " + days(wanted.days());
			case Condition.OnDays wanted when wanted.least() != null ->
				"at least " + value(measured, wanted.least()) + " on " + days(wanted.days());
			case Condition.OnDays wanted -> "at most " + value(measured, wanted.most()) + " on " + days(wanted.days());
		};
	}

	static String result(SavedHabit habit, Habit.Result result) {
		if (result.stop() != null) {
			return stopped(result.stop());
		}
		return "weeks kept in a row " + result.streak() + "; " + result.weeks()
			.stream()
			.map(week -> "week of " + week.monday() + " " + state(week) + ", " + done(habit.measured(), week))
			.collect(Collectors.joining("; "));
	}

	private static String state(Week week) {
		return switch (week.state()) {
			case kept -> "kept";
			case missed -> "missed";
			case running -> "still running";
			case notEnoughData -> "not enough data";
		};
	}

	private static String done(Measured measured, Week week) {
		return switch (week.condition()) {
			case Condition.WeekTotal _ -> value(measured, week.done()) + " of " + value(measured, week.wanted());
			case Condition.OnDays _ -> number(week.done()) + " of " + days((int) week.wanted());
		};
	}

	private static String stopped(StopReason why) {
		return "no new data, " + switch (why) {
			case notConnected, keyRefused, syncStopped -> "the watch sends none";
			case erased -> "the records were erased";
			case planEnded, planRemoved -> "its source ended";
		};
	}

	private static String days(int days) {
		return days == 1 ? "1 day of the week" : days + " days of the week";
	}

	private static String thing(Measured measured) {
		return switch (measured.measure()) {
			case weight -> "body weight";
			case energy -> "energy eaten a day";
			case energyBalance -> "energy over (above 0) or under the target of the day";
			case protein -> "protein a day";
			case carbs -> "carbohydrate a day";
			case fat -> "fat a day";
			case sleep -> "time asleep";
			case bedtime -> "bedtime";
			case wakeTime -> "wake time";
			case sleepScore -> "sleep score";
			case naps -> "naps a day";
			case heartRateVariability -> "heart rate variability";
			case restingHeartRate -> "resting heart rate";
			case bodyBattery -> "Body Battery on waking";
			case trainingSessions, trainingMinutes, trainingKm, trainingKcal, trainingLoad ->
				Measured.ANY_KIND.equals(measured.kind()) ? "training of any kind" : "training of the kind " + measured.kind();
			case typed -> "a number the owner types";
			case tick -> "ticked by hand";
			case plan -> throw new IllegalArgumentException("never sent");
		};
	}

	private static String value(Measured measured, double value) {
		return switch (measured.measure()) {
			case bedtime -> Measure.clockOf(value).toString();
			case wakeTime -> LocalTime.MIDNIGHT.plusMinutes(Math.round(value)).toString();
			default -> number(value) + unit(measured);
		};
	}

	/** A distance between two times is in minutes. */
	private static String distance(Measured measured, double value) {
		return switch (measured.measure()) {
			case bedtime, wakeTime -> number(value) + " min";
			default -> value(measured, value);
		};
	}

	private static String unit(Measured measured) {
		return switch (measured.measure()) {
			case weight -> " kg";
			case energy, energyBalance, trainingKcal -> " kcal";
			case protein, carbs, fat -> " g";
			case sleep, naps, trainingMinutes -> " min";
			case heartRateVariability -> " ms";
			case restingHeartRate -> " beats a minute";
			case trainingSessions -> " sessions";
			case trainingKm -> " km";
			case trainingLoad -> " load";
			case typed -> measured.unit() == null ? "" : " " + measured.unit();
			default -> "";
		};
	}

	private static String number(double value) {
		return BigDecimal.valueOf(value).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
	}

}
