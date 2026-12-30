package app.topend.api.care.domain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import app.topend.api.device.Refused;

/**
 * A plan or routine as its saved records make it.
 *
 * @param versions those that count, oldest first, at least one: the one in force on a day is the
 * last that starts on or before it
 */
public record Plan(String id, List<PlanVersion> versions) {

	public Plan {
		versions = List.copyOf(versions);
	}

	/**
	 * Reads one plan's records in the order they were saved. A later one replaces every version from
	 * its first day on, and every one that had not started when it was saved. Empty when there is no
	 * record or the plan was removed.
	 */
	public static Optional<Plan> of(List<PlanVersion> saved) {
		List<PlanVersion> counting = new ArrayList<>();
		for (PlanVersion next : saved) {
			if (next.action() == PlanVersion.Action.removal) {
				return Optional.empty();
			}
			counting.removeIf(replacedBy(next.from(), next.savedOn()));
			counting.add(next);
		}
		return counting.isEmpty() ? Optional.empty() : Optional.of(new Plan(counting.getFirst().planId(), counting));
	}

	/** Every plan that was not removed, in the order they were first saved. */
	public static List<Plan> all(List<PlanVersion> saved) {
		return saved.stream()
			.collect(Collectors.groupingBy(PlanVersion::planId, LinkedHashMap::new, Collectors.toList()))
			.values()
			.stream()
			.map(Plan::of)
			.flatMap(Optional::stream)
			.toList();
	}

	private static Predicate<PlanVersion> replacedBy(LocalDate from, LocalDate savedOn) {
		return version -> version.from().isAfter(savedOn) || !version.from().isBefore(from);
	}

	public LocalDate start() {
		return this.versions.getFirst().from();
	}

	/** The version saved last, a planned change included: its name and kind are the plan's. */
	public PlanVersion latest() {
		return this.versions.getLast();
	}

	/** Whether the last day has passed (R92). */
	public boolean ended(LocalDate today) {
		return latest().end() != null && latest().end().isBefore(today);
	}

	/** The version in force on {@code date}, also after its last day; empty before the first day. */
	public Optional<PlanVersion> versionOn(LocalDate date) {
		return this.versions.stream()
			.filter(version -> !version.from().isAfter(date))
			.reduce((earlier, later) -> later);
	}

	/** The version that makes the plan due on {@code date}; empty when it is not due. */
	public Optional<PlanVersion> dueOn(LocalDate date) {
		return versionOn(date).filter(version -> version.dueOn(date));
	}

	/** The first day after {@code date} on which the plan is due; empty when it is not due again. */
	public Optional<LocalDate> nextDueAfter(LocalDate date) {
		for (int i = 0; i < this.versions.size(); i++) {
			PlanVersion version = this.versions.get(i);
			LocalDate first = version.from().isAfter(date) ? version.from() : date.plusDays(1);
			LocalDate until = first.plusDays(PlanDraft.MAX_EVERY);
			if (i + 1 < this.versions.size() && this.versions.get(i + 1).from().isBefore(until)) {
				until = this.versions.get(i + 1).from();
			}
			for (LocalDate day = first; day.isBefore(until); day = day.plusDays(1)) {
				if (version.dueOn(day)) {
					return Optional.of(day);
				}
			}
		}
		return Optional.empty();
	}

	/** The first version of a new plan. */
	public static PlanVersion first(PlanVersion version) {
		return version.schedule() == Schedule.every ? version.countedFrom(version.from()) : version;
	}

	/**
	 * A change, checked against this plan. A plan that has not started is changed as a whole, its
	 * first day included; any other from its first day on (R91). "Every so many days" keeps its count
	 * while the number of days stays the same (R90).
	 */
	public PlanVersion change(PlanVersion next) {
		if ((next.kind() == Kind.routine) != (latest().kind() == Kind.routine)) {
			throw new Refused("kind");
		}
		if (!start().isAfter(next.savedOn()) && next.from().isBefore(start())) {
			throw new Refused("from");
		}
		if (next.schedule() != Schedule.every) {
			return next;
		}
		return this.versions.stream()
			.filter(replacedBy(next.from(), next.savedOn()).negate())
			.reduce((earlier, later) -> later)
			.filter(before -> before.schedule() == Schedule.every && Objects.equals(before.every(), next.every()))
			.map(before -> next.countedFrom(before.countedFrom()))
			.orElseGet(() -> next.countedFrom(next.from()));
	}

	/** The stop after {@code lastDay}: later versions and dose steps no longer count (R92). */
	public PlanVersion stop(LocalDate lastDay, PlanVersion.Stamp stamp) {
		if (lastDay == null || !PlanDraft.savable(lastDay)) {
			throw new Refused("lastDay");
		}
		return versionOn(lastDay).orElseThrow(() -> new Refused("lastDay")).stopped(lastDay, stamp);
	}

	public PlanVersion removal(PlanVersion.Stamp stamp) {
		return PlanVersion.removal(stamp);
	}

}
