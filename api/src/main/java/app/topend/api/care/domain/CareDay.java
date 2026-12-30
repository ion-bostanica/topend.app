package app.topend.api.care.domain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import app.topend.api.device.DeviceRecord;

/**
 * One day as it was planned and marked (R33, R93, R98).
 *
 * @param items in the order of the parts of the day and then of the plans
 */
public record CareDay(LocalDate date, List<Item> items, List<AsNeeded> asNeeded) {

	/** @param mark null when the item is not marked */
	public record Item(String planId, String versionId, DayPart part, MadeFor madeFor, Mark mark) {
	}

	/**
	 * An as-needed plan on this day, also one that is not offered any more but was used.
	 *
	 * @param version the one in force
	 * @param lastUse the last one before this day, or null
	 */
	public record AsNeeded(String planId, PlanVersion version, Double amount, boolean offered, Use lastUse, List<Use> uses) {
	}

	/**
	 * @param marks every mark of the day, others are left out
	 * @param standing every use as {@link Use#standing} lists them
	 */
	public static CareDay of(LocalDate date, List<Plan> plans, List<Mark> marks, List<Use> standing) {
		List<Mark> ofDay = marks.stream().filter(mark -> mark.date().equals(date)).toList();
		List<Item> items = new ArrayList<>();
		for (DayPart part : DayPart.values()) {
			for (Plan plan : plans) {
				item(plan, date, part, ofDay).ifPresent(items::add);
			}
		}
		return new CareDay(date, List.copyOf(items),
				plans.stream().map(plan -> asNeeded(plan, date, standing)).flatMap(Optional::stream).toList());
	}

	/** A marked item as it was marked, whatever the plan became later; any other as it is due now. */
	static Optional<Item> item(Plan plan, LocalDate date, DayPart part, List<Mark> ofDay) {
		return DeviceRecord.counting(ofDay.stream().filter(mark -> mark.of(plan.id(), part)).toList())
			.filter(mark -> !mark.cleared())
			.map(mark -> new Item(plan.id(), mark.versionId(), part, mark.madeFor(), mark))
			.or(() -> plan.versionOn(date)
				.flatMap(version -> version.itemOn(date, part)
					.map(madeFor -> new Item(plan.id(), version.id(), part, madeFor, null))));
	}

	private static Optional<AsNeeded> asNeeded(Plan plan, LocalDate date, List<Use> standing) {
		List<Use> ofPlan = standing.stream().filter(use -> use.planId().equals(plan.id())).toList();
		List<Use> uses = ofPlan.stream().filter(use -> use.date().equals(date)).toList();
		Use last = ofPlan.stream()
			.filter(use -> use.date().isBefore(date))
			.reduce((earlier, later) -> later)
			.orElse(null);
		return plan.versionOn(date)
			.map(version -> new AsNeeded(plan.id(), version, version.amountOn(date), version.offeredOn(date), last, uses))
			.filter(entry -> entry.offered() || !uses.isEmpty());
	}

}
