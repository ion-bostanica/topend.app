package app.topend.api.nutrition.domain.targets;

import java.time.LocalDate;
import java.util.Optional;

/**
 * Computes one date's targets on read (R26, decision 25). Resting energy is Mifflin-St Jeor
 * (10 × kg + 6.25 × cm − 5 × age on the date, +5 for a man, −161 for a woman); day energy is
 * resting energy × daily-living factor + the day's activity energy, then ± the goal phase's
 * share; protein and fat are g/kg of the day type; carbs fill the rest at 4 kcal/g, never below 0.
 */
public final class TargetEngine {

	static final double KCAL_PER_G_PROTEIN = 4;

	static final double KCAL_PER_G_CARBS = 4;

	static final double KCAL_PER_G_FAT = 9;

	private TargetEngine() {
	}

	public static double restingKcal(Profile profile, double weightKg, LocalDate date) {
		double base = 10 * weightKg + 6.25 * profile.heightCm() - 5 * profile.ageOn(date);
		return base + (profile.sex() == Profile.Sex.male ? 5 : -161);
	}

	/** @param planned the day type of a confirmed plan; without one the week in the settings gives it (R181) */
	public static DayTarget target(LocalDate date, Profile profile, TargetSettings settings,
			DayTarget.BodyWeight weight, DayTarget.Recorded recorded, Optional<DayType> planned) {
		DayType type = planned.orElseGet(() -> settings.dayTypeOn(date));
		DayTarget.DayTypeSource source = planned.isPresent() ? DayTarget.DayTypeSource.plan
				: DayTarget.DayTypeSource.settings;
		TargetSettings.DayFactors factors = settings.factorsFor(type);
		DayTarget.ActivityEnergy activity = new DayTarget.ActivityEnergy(factors.plannedActivityKcal(), recorded);
		double resting = restingKcal(profile, weight.kg(), date);
		double energy = (resting * settings.dailyLivingFactor() + activity.kcal())
				* (1 + settings.phaseShares().of(settings.goalPhase()));
		long kcal = Math.round(energy);
		long protein = Math.round(factors.proteinGPerKg() * weight.kg());
		long fat = Math.round(factors.fatGPerKg() * weight.kg());
		long carbs = Math.max(0, Math.round((kcal - protein * KCAL_PER_G_PROTEIN - fat * KCAL_PER_G_FAT) / KCAL_PER_G_CARBS));
		boolean fast = settings.fastingWindows().stream().anyMatch(window -> window.covers(date, profile.zoneId()));
		return new DayTarget(date, type, source, settings.goalPhase(), fast, kcal, protein, fat, carbs,
				Math.round(resting), Math.round(activity.kcal()), activity.source(), Math.round(activity.plannedKcal()),
				Math.round(recorded.kcal()), recorded.complete(), weight.kg(), weight.date(), settings.id());
	}

}
