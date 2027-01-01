package app.topend.api.planning.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * One saved record of a plan, never changed afterwards.
 *
 * @param planId the plan it is of, the same in all its versions
 * @param after the version of the plan it was saved over, null for a proposal
 * @param savedOn the owner's local date
 * @param zone the time zone that date was read in
 * @param days the days it names; of a removal only the dates count
 * @param rules the rules as they were when it was checked, in the owner's order, guidance among them
 * @param overridden the rules the owner confirmed it against
 * @param written how it came about, null for all but a proposal
 */
public record TrainingPlanVersion(String id, String planId, String after, Action action, PlanKind kind,
		LocalDate savedOn, String zone, Days days, List<KeptRule> rules, List<Overridden> overridden, Written written,
		String author, Instant savedAt) {

	public enum Action {

		propose, edit, confirm, change, reject, remove

	}

	/** The days it sets: none before its own save date, and none while the plan is not confirmed (R180). */
	Days sets() {
		return switch (this.action) {
			case confirm, change, remove -> this.days.from(this.savedOn);
			case propose, edit, reject -> Days.NONE;
		};
	}

	/** Every day a version of the plan names, in any of its versions. */
	public static Set<LocalDate> datesNamed(String planId, List<TrainingPlanVersion> saved) {
		return saved.stream()
			.filter(version -> version.planId().equals(planId))
			.flatMap(version -> version.days().dates().stream())
			.collect(Collectors.toSet());
	}

	/**
	 * The last version of the plan of a kind that still waits for the owner's answer (R176).
	 *
	 * @param saved every version, in the order they were saved
	 * @param asked when the owner last asked for a plan of this kind, or null
	 */
	public static Optional<TrainingPlanVersion> waiting(List<TrainingPlanVersion> saved, PlanKind kind,
			LocalDate today, Instant asked) {
		return saved.stream()
			.filter(version -> version.action() == Action.propose && version.kind() == kind)
			.reduce((_, later) -> later)
			.filter(proposed -> asked == null || !proposed.savedAt().isBefore(asked))
			.flatMap(proposed -> saved.stream()
				.filter(version -> version.planId().equals(proposed.planId()))
				.reduce((_, later) -> later))
			.filter(version -> version.action() == Action.propose || version.action() == Action.edit)
			.filter(version -> !version.days().from(today).dates().isEmpty());
	}

}
