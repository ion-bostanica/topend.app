package app.topend.api.nutrition.domain.targets;

import java.time.LocalDate;

/**
 * One local date's energy and macro targets, with what they were computed from: the day type and
 * whether a confirmed plan or the week in the settings gave it (R181), the weight and its
 * date (R80), the activity energy with the planned and the recorded figure and which of them
 * counts (R87, R126), and whether a fasting window covers the whole day (R28).
 */
public record DayTarget(LocalDate date, DayType dayType, DayTypeSource dayTypeSource, GoalPhase goalPhase,
		boolean fast, long kcal, long proteinG, long fatG, long carbsG, long restingKcal, long activityKcal,
		ActivityEnergy.Source activitySource, long plannedActivityKcal, long recordedActivityKcal,
		boolean dayComplete, double weightKg, LocalDate weightDate, String settingsId) {

	/** Where the day type came from (R181). */
	public enum DayTypeSource {

		plan, settings

	}

	/**
	 * What was recorded on a day.
	 *
	 * @param complete whether the day is over and nothing more is expected for it (R38)
	 */
	public record Recorded(double kcal, boolean complete) {

		public static final Recorded NOTHING = new Recorded(0, false);

	}

	/** The day type's plan beside what was recorded, and the rule which of them counts (R87). */
	public record ActivityEnergy(double plannedKcal, Recorded recorded) {

		public enum Source {

			planned, recorded

		}

		/** A recording counts once the day is complete, before that only when it reaches the plan. */
		public Source source() {
			boolean counts = this.recorded.kcal() > 0
					&& (this.recorded.complete() || this.recorded.kcal() >= this.plannedKcal);
			return counts ? Source.recorded : Source.planned;
		}

		public double kcal() {
			return source() == Source.recorded ? this.recorded.kcal() : this.plannedKcal;
		}

	}

	/** The weight a target used and the local date it was taken. */
	public record BodyWeight(double kg, LocalDate date) {
	}

}
