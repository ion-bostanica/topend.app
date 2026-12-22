package app.topend.api.nutrition.domain.targets;

import java.time.LocalDate;

/**
 * One local date's energy and macro targets, with what they were computed from: the weight
 * and its date (R80), the activity energy and whether it was planned or recorded (R87), and
 * whether a fasting window covers the whole day (R28).
 */
public record DayTarget(LocalDate date, DayType dayType, GoalPhase goalPhase, boolean fast, long kcal, long proteinG,
		long fatG, long carbsG, long restingKcal, long activityKcal, ActivityEnergy.Source activitySource,
		double weightKg, LocalDate weightDate, String settingsId) {

	/** The day's activity energy: the day type's plan, or a recorded activity that replaces it. */
	public record ActivityEnergy(double kcal, Source source) {

		public enum Source {

			planned, recorded

		}

	}

	/** The weight a target used and the local date it was taken. */
	public record BodyWeight(double kg, LocalDate date) {
	}

}
