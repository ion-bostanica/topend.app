package app.topend.api.nutrition.domain.targets;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * One saved version of the target factors (decision 25). A version is in effect from the local
 * date it was saved on until the next one; {@code edited} names the factors the owner has set
 * at least once, every other factor still holds its default.
 */
public record TargetSettings(String id, LocalDate effectiveFrom, double dailyLivingFactor, DayFactors hard,
		DayFactors easy, DayFactors rest, List<DayType> week, GoalPhase goalPhase, PhaseShares phaseShares,
		List<FastingWindow> fastingWindows, Set<String> edited, String author, Instant savedAt) {

	public static final List<String> FACTORS = List.of("dailyLivingFactor", "hard", "easy", "rest", "week",
			"goalPhase", "phaseShares", "fastingWindows");

	/** The factors before any edit: general values, not personal ones. */
	public static final TargetSettings DEFAULTS = new TargetSettings(null, null, 1.2, new DayFactors(600, 2.0, 1.0),
			new DayFactors(300, 1.8, 0.9), new DayFactors(0, 1.6, 0.8),
			List.of(DayType.hard, DayType.easy, DayType.hard, DayType.easy, DayType.rest, DayType.hard, DayType.rest),
			GoalPhase.staySteady, new PhaseShares(-0.15, 0.10, 0), List.of(), Set.of(), null, null);

	public TargetSettings {
		if (week == null || week.size() != 7 || week.stream().anyMatch(Objects::isNull)) {
			throw new IllegalArgumentException("week must name a day type for each of the 7 weekdays");
		}
		week = List.copyOf(week);
		fastingWindows = fastingWindows == null ? List.of() : List.copyOf(fastingWindows);
		edited = edited == null ? Set.of() : Set.copyOf(edited);
	}

	/** Planned activity energy and protein and fat per kilogram of body weight, for one day type. */
	public record DayFactors(double plannedActivityKcal, double proteinGPerKg, double fatGPerKg) {
	}

	/** The share of energy each goal phase adds (positive) or takes (negative). */
	public record PhaseShares(double loseFat, double getStronger, double staySteady) {

		public double of(GoalPhase phase) {
			return switch (phase) {
				case loseFat -> this.loseFat;
				case getStronger -> this.getStronger;
				case staySteady -> this.staySteady;
			};
		}

	}

	/** The owner's changes: a null field leaves that factor as it is. */
	public record Change(Double dailyLivingFactor, DayFactors hard, DayFactors easy, DayFactors rest,
			List<DayType> week, GoalPhase goalPhase, PhaseShares phaseShares, List<FastingWindow> fastingWindows) {
	}

	/**
	 * The version in effect on {@code date}: the last saved with {@code effectiveFrom} on or before it, else
	 * the defaults.
	 *
	 * @param history every version, oldest first
	 */
	public static TargetSettings inEffectOn(LocalDate date, List<TargetSettings> history) {
		return history.stream()
			.filter(version -> !version.effectiveFrom().isAfter(date))
			.reduce((earlier, later) -> later)
			.orElse(DEFAULTS);
	}

	public DayType dayTypeOn(LocalDate date) {
		return this.week.get(date.getDayOfWeek().getValue() - DayOfWeek.MONDAY.getValue());
	}

	public DayFactors factorsFor(DayType type) {
		return switch (type) {
			case hard -> this.hard;
			case easy -> this.easy;
			case rest -> this.rest;
		};
	}

	/** Factors never edited, which still hold their defaults. */
	public List<String> defaults() {
		return FACTORS.stream().filter(factor -> !this.edited.contains(factor)).toList();
	}

	public TargetSettings apply(Change change, String newId, LocalDate from, String by, Instant now) {
		Set<String> nowEdited = new LinkedHashSet<>(this.edited);
		List<String> touched = new ArrayList<>();
		if (change.dailyLivingFactor() != null) {
			touched.add("dailyLivingFactor");
		}
		if (change.hard() != null) {
			touched.add("hard");
		}
		if (change.easy() != null) {
			touched.add("easy");
		}
		if (change.rest() != null) {
			touched.add("rest");
		}
		if (change.week() != null) {
			touched.add("week");
		}
		if (change.goalPhase() != null) {
			touched.add("goalPhase");
		}
		if (change.phaseShares() != null) {
			touched.add("phaseShares");
		}
		if (change.fastingWindows() != null) {
			touched.add("fastingWindows");
		}
		nowEdited.addAll(touched);
		TargetSettings next = new TargetSettings(newId, from,
				change.dailyLivingFactor() != null ? change.dailyLivingFactor() : this.dailyLivingFactor,
				change.hard() != null ? change.hard() : this.hard, change.easy() != null ? change.easy() : this.easy,
				change.rest() != null ? change.rest() : this.rest, change.week() != null ? change.week() : this.week,
				change.goalPhase() != null ? change.goalPhase() : this.goalPhase,
				change.phaseShares() != null ? change.phaseShares() : this.phaseShares,
				change.fastingWindows() != null ? change.fastingWindows() : this.fastingWindows, nowEdited, by, now);
		next.validate();
		return next;
	}

	private void validate() {
		if (this.dailyLivingFactor < 1.0 || this.dailyLivingFactor > 2.5) {
			throw new IllegalArgumentException("dailyLivingFactor must be 1.0 to 2.5");
		}
		for (DayFactors factors : List.of(this.hard, this.easy, this.rest)) {
			if (factors.plannedActivityKcal() < 0 || factors.proteinGPerKg() < 0 || factors.fatGPerKg() < 0) {
				throw new IllegalArgumentException("day type factors must not be negative");
			}
		}
		for (double share : List.of(this.phaseShares.loseFat(), this.phaseShares.getStronger(),
				this.phaseShares.staySteady())) {
			if (share < -0.5 || share > 0.5) {
				throw new IllegalArgumentException("phase shares must be -0.5 to 0.5");
			}
		}
	}

}
