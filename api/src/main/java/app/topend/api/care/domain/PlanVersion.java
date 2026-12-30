package app.topend.api.care.domain;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import app.topend.api.device.Refused;

/**
 * One saved record of a plan or routine, never changed afterwards (ADR 0017). A stop is the version
 * in force on the last day, saved again with that last day; a removal holds only its ids, author and
 * times.
 *
 * @param from the first day this version holds for
 * @param countedFrom the day "every so many days" is counted from; null for any other schedule
 * @param doses the first starts on {@code from}, each later one is a dose step; none for a routine
 * @param end the last day it is due; null when it has none
 * @param savedOn the owner's local date when it was saved, which tells what had not started then
 */
public record PlanVersion(String id, String planId, Action action, LocalDate from, LocalDate countedFrom, Kind kind,
		String name, String purpose, String note, String unit, List<Dose> doses, Schedule schedule,
		List<DayOfWeek> weekdays, Integer every, List<Slot> parts, LocalDate end, List<Step> steps, LocalDate savedOn,
		String author, Instant savedAt) {

	public enum Action {

		version, stop, removal

	}

	public record Dose(LocalDate day, double amount) {
	}

	/** A part of the day the plan is due in, with its clock time or null. */
	public record Slot(DayPart part, LocalTime time) {
	}

	/** A step of a routine; its id stays when the step moves or is renamed. */
	public record Step(String id, String text) {
	}

	/** Who saves a record, when, and under which ids. */
	public record Stamp(String id, String planId, LocalDate savedOn, String author, Instant savedAt) {
	}

	public PlanVersion {
		doses = doses == null ? List.of() : List.copyOf(doses);
		weekdays = weekdays == null ? List.of() : List.copyOf(weekdays);
		parts = parts == null ? List.of() : List.copyOf(parts);
		steps = steps == null ? List.of() : List.copyOf(steps);
	}

	/** The version or stop among a plan's records that a device names, also one that was replaced since. */
	static PlanVersion named(List<PlanVersion> saved, String versionId) {
		return saved.stream()
			.filter(version -> version.id().equals(versionId))
			.findFirst()
			.orElseThrow(() -> new Refused(Refused.GONE));
	}

	static PlanVersion removal(Stamp stamp) {
		return new PlanVersion(stamp.id(), stamp.planId(), Action.removal, null, null, null, null, null, null, null,
				null, null, null, null, null, null, null, stamp.savedOn(), stamp.author(), stamp.savedAt());
	}

	PlanVersion countedFrom(LocalDate day) {
		return new PlanVersion(this.id, this.planId, this.action, this.from, day, this.kind, this.name, this.purpose,
				this.note, this.unit, this.doses, this.schedule, this.weekdays, this.every, this.parts, this.end,
				this.steps, this.savedOn, this.author, this.savedAt);
	}

	PlanVersion stopped(LocalDate lastDay, Stamp stamp) {
		return new PlanVersion(stamp.id(), stamp.planId(), Action.stop, this.from, this.countedFrom, this.kind,
				this.name, this.purpose, this.note, this.unit,
				this.doses.stream().filter(dose -> !dose.day().isAfter(lastDay)).toList(), this.schedule,
				this.weekdays, this.every, this.parts, lastDay, this.steps, stamp.savedOn(), stamp.author(),
				stamp.savedAt());
	}

	/** The amount on {@code date}, after the last dose step on or before it; null for a routine. */
	public Double amountOn(LocalDate date) {
		return this.doses.stream()
			.filter(dose -> !dose.day().isAfter(date))
			.reduce((earlier, later) -> later)
			.map(Dose::amount)
			.orElse(null);
	}

	/** What the plan lists in {@code part} of {@code date} by this version; empty when it is not due then. */
	Optional<MadeFor> itemOn(LocalDate date, DayPart part) {
		if (this.from.isAfter(date) || !dueOn(date)) {
			return Optional.empty();
		}
		return this.parts.stream()
			.filter(slot -> slot.part() == part)
			.findFirst()
			.map(slot -> new MadeFor(this.kind, this.name, amountOn(date), this.unit, this.parts.size(), slot.time(),
					this.note, this.steps));
	}

	/** Whether it is logged as needed on {@code date} (R93). */
	boolean offeredOn(LocalDate date) {
		return this.schedule == Schedule.need && (this.end == null || !date.isAfter(this.end));
	}

	/** Whether the schedule names {@code date}, a day from {@code from} on; as needed never does (R93). */
	boolean dueOn(LocalDate date) {
		if (this.end != null && date.isAfter(this.end)) {
			return false;
		}
		return switch (this.schedule) {
			case daily -> true;
			case days -> this.weekdays.contains(date.getDayOfWeek());
			case every -> ChronoUnit.DAYS.between(this.countedFrom, date) % this.every == 0;
			case need -> false;
		};
	}

}
