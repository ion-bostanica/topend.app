package app.topend.api.care.domain;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * A plan or routine and whether it still runs, for a reader that keeps its id.
 *
 * @param name of the version saved last, like {@code kind}
 * @param start its first day
 * @param lastDay the last day it is due; null when it has none
 * @param gaps the days between the last day of a version and the first day of the next one
 */
public record KnownPlan(String id, String name, Kind kind, LocalDate start, LocalDate lastDay, List<Gap> gaps,
		State state) {

	/** From the first to the last day, both included. */
	public record Gap(LocalDate from, LocalDate to) {

		private boolean holds(LocalDate date) {
			return !date.isBefore(this.from) && !date.isAfter(this.to);
		}

	}

	public enum State {

		/** Also one that starts later. */
		running,

		/** Its last day has passed. */
		ended,

		removed

	}

	public KnownPlan {
		gaps = List.copyOf(gaps);
	}

	/** Whether a version holds for {@code date} and its last day has not passed. */
	public boolean runsOn(LocalDate date) {
		return !date.isBefore(this.start) && (this.lastDay == null || !date.isAfter(this.lastDay)) && !inGap(date);
	}

	/** Whether it is over on {@code date}, also when a later version starts it again. */
	public boolean overOn(LocalDate date) {
		return this.lastDay != null && date.isAfter(this.lastDay) || inGap(date);
	}

	private boolean inGap(LocalDate date) {
		return this.gaps.stream().anyMatch(gap -> gap.holds(date));
	}

	/** Every plan with a record, in the order they were first saved. */
	public static List<KnownPlan> all(List<PlanVersion> saved, LocalDate today) {
		return saved.stream()
			.collect(Collectors.groupingBy(PlanVersion::planId, LinkedHashMap::new, Collectors.toList()))
			.values()
			.stream()
			.flatMap(records -> of(records, today).stream())
			.toList();
	}

	private static List<KnownPlan> of(List<PlanVersion> records, LocalDate today) {
		List<PlanVersion> versions = records.stream()
			.filter(record -> record.action() != PlanVersion.Action.removal)
			.toList();
		boolean removed = versions.size() < records.size();
		return Plan.of(versions)
			.map(plan -> new KnownPlan(plan.id(), plan.latest().name(), plan.latest().kind(), plan.start(),
					plan.latest().end(), gaps(plan.versions()),
					removed ? State.removed : plan.ended(today) ? State.ended : State.running))
			.stream()
			.toList();
	}

	private static List<Gap> gaps(List<PlanVersion> versions) {
		return IntStream.range(1, versions.size())
			.filter(i -> versions.get(i - 1).end() != null)
			.mapToObj(i -> new Gap(versions.get(i - 1).end().plusDays(1), versions.get(i).from().minusDays(1)))
			.filter(gap -> !gap.to().isBefore(gap.from()))
			.toList();
	}

}
