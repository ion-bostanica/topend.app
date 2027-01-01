package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;

import app.topend.api.planning.domain.TrainingPlanVersion.Action;

/**
 * What is confirmed for each date, worked out from the saved versions: the last confirm, change or
 * removal that names a date sets it, whatever its kind (R180).
 *
 * @param days the confirmed days; a date whose plan was removed is not in it
 * @param setBy the version that set each date, also a removal
 */
public record Confirmed(Days days, Map<LocalDate, TrainingPlanVersion> setBy) {

	/** @param saved every version, in the order they were saved */
	public static Confirmed of(List<TrainingPlanVersion> saved) {
		Days days = Days.NONE;
		Map<LocalDate, TrainingPlanVersion> setBy = new TreeMap<>();
		for (TrainingPlanVersion version : saved) {
			Days set = version.sets();
			days = version.action() == Action.remove ? days.without(set.dates()) : days.with(set);
			set.dates().forEach(date -> setBy.put(date, version));
		}
		return new Confirmed(days, Map.copyOf(setBy));
	}

	/** The days of a change whose sessions differ from what is confirmed; the others are not saved with it. */
	public Days changed(Days sent) {
		return sent.only(date -> !this.days.covers(date) || !this.days.on(date).equals(sent.on(date)));
	}

	/** Every day of a plan that is confirmed now, also where a day plan changed it. */
	public Days ofPlan(String planId, List<TrainingPlanVersion> saved) {
		return this.days.only(datesOf(planId, saved)::contains);
	}

	/**
	 * Every day a plan was confirmed for, a removed one too. A later week plan takes the days it is
	 * confirmed for from every other plan, a later day plan only from other day plans.
	 */
	public Set<LocalDate> datesOf(String planId, List<TrainingPlanVersion> saved) {
		Set<LocalDate> dates = new HashSet<>();
		PlanKind kind = null;
		for (TrainingPlanVersion version : saved) {
			if (version.planId().equals(planId)) {
				kind = version.kind();
				dates.addAll(version.sets().dates());
			}
			else if (version.action() == Action.confirm && (version.kind() == PlanKind.week || kind == PlanKind.day)) {
				dates.removeAll(version.sets().dates());
			}
		}
		return dates;
	}

	/** The version that set one of these dates last, also a removal. */
	public Optional<TrainingPlanVersion> lastOn(Collection<LocalDate> dates) {
		return dates.stream()
			.map(this.setBy::get)
			.filter(Objects::nonNull)
			.max(Comparator.comparing(TrainingPlanVersion::savedAt).thenComparing(TrainingPlanVersion::id));
	}

}
