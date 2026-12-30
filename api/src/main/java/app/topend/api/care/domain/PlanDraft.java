package app.topend.api.care.domain;

import java.time.DateTimeException;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

import app.topend.api.care.domain.PlanVersion.Dose;
import app.topend.api.care.domain.PlanVersion.Slot;
import app.topend.api.care.domain.PlanVersion.Stamp;
import app.topend.api.care.domain.PlanVersion.Step;
import app.topend.api.device.Refused;

/**
 * A version as the form sends it, unchecked. {@link #version(Stamp)} holds every limit of the form
 * and refuses with the field's code; a field that does not belong to the kind or the schedule is
 * left out, not refused.
 */
public record PlanDraft(LocalDate from, String kind, String name, String purpose, String note, String unit,
		List<DoseDraft> doses, String schedule, List<String> weekdays, Double every, List<SlotDraft> parts,
		LocalDate end, List<Step> steps) {

	public static final Set<String> UNITS = Set.of("mg", "µg", "g", "ml", "IU", "tablet", "capsule", "drop", "puff");

	static final int TEXT = 80;

	static final int MIN_EVERY = 2;

	static final int MAX_EVERY = 90;

	public record DoseDraft(LocalDate day, Double amount) {
	}

	public record SlotDraft(String part, String time) {
	}

	public PlanVersion version(Stamp stamp) {
		Kind checkedKind = oneOf(Kind.values(), this.kind, "kind");
		if (this.from == null || !savable(this.from)) {
			throw new Refused("from");
		}
		if (this.end != null && (this.end.isBefore(this.from) || !savable(this.end))) {
			throw new Refused("end");
		}
		Schedule checkedSchedule = oneOf(Schedule.values(), this.schedule, "schedule");
		boolean routine = checkedKind == Kind.routine;
		return new PlanVersion(stamp.id(), stamp.planId(), PlanVersion.Action.version, this.from, null, checkedKind,
				required(this.name, "name"), optional(this.purpose, "purpose"), optional(this.note, "note"),
				routine ? null : checkedUnit(), routine ? List.of() : checkedDoses(checkedSchedule), checkedSchedule,
				checkedSchedule == Schedule.days ? checkedWeekdays() : List.of(),
				checkedSchedule == Schedule.every ? checkedEvery() : null,
				checkedSchedule == Schedule.need ? List.of() : checkedParts(), this.end,
				routine ? checkedSteps() : List.of(), stamp.savedOn(), stamp.author(), stamp.savedAt());
	}

	/** A date input takes years no calendar needs, and the database cannot hold all of them. */
	static boolean savable(LocalDate date) {
		return date.getYear() >= 1900 && date.getYear() <= 9999;
	}

	private String checkedUnit() {
		if (this.unit == null || !UNITS.contains(this.unit)) {
			throw new Refused("unit");
		}
		return this.unit;
	}

	private List<Dose> checkedDoses(Schedule checkedSchedule) {
		if (this.doses == null || this.doses.isEmpty() || !aboveZero(this.doses.getFirst())) {
			throw new Refused("amount");
		}
		if (!this.from.equals(this.doses.getFirst().day())) {
			throw new Refused("doses");
		}
		if (checkedSchedule == Schedule.need) {
			return List.of(new Dose(this.from, this.doses.getFirst().amount()));
		}
		List<DoseDraft> later = this.doses.subList(1, this.doses.size());
		boolean inside = later.stream()
			.allMatch(step -> aboveZero(step) && step.day() != null && step.day().isAfter(this.from)
					&& savable(step.day()) && (this.end == null || !step.day().isAfter(this.end)));
		if (!inside || later.stream().map(DoseDraft::day).distinct().count() < later.size()) {
			throw new Refused("doses");
		}
		return this.doses.stream()
			.map(step -> new Dose(step.day(), step.amount()))
			.sorted(Comparator.comparing(Dose::day))
			.toList();
	}

	private static boolean aboveZero(DoseDraft dose) {
		return dose != null && dose.amount() != null && dose.amount() > 0 && Double.isFinite(dose.amount());
	}

	private List<DayOfWeek> checkedWeekdays() {
		if (this.weekdays == null || this.weekdays.isEmpty()) {
			throw new Refused("weekdays");
		}
		return this.weekdays.stream()
			.map(day -> oneOf(DayOfWeek.values(), day, "weekdays"))
			.distinct()
			.sorted()
			.toList();
	}

	private Integer checkedEvery() {
		if (this.every == null || !(this.every >= MIN_EVERY && this.every <= MAX_EVERY)
				|| this.every != Math.rint(this.every)) {
			throw new Refused("every");
		}
		return this.every.intValue();
	}

	private List<Slot> checkedParts() {
		if (this.parts == null || this.parts.isEmpty() || this.parts.stream().anyMatch(Objects::isNull)) {
			throw new Refused("parts");
		}
		List<Slot> slots = this.parts.stream()
			.map(slot -> new Slot(oneOf(DayPart.values(), slot.part(), "parts"), time(slot.time())))
			.sorted(Comparator.comparing(Slot::part))
			.toList();
		if (distinct(slots, Slot::part) < slots.size()) {
			throw new Refused("parts");
		}
		return slots;
	}

	private static LocalTime time(String time) {
		if (time == null || time.isBlank()) {
			return null;
		}
		try {
			return LocalTime.parse(time);
		}
		catch (DateTimeException notATime) {
			throw new Refused("parts");
		}
	}

	private List<Step> checkedSteps() {
		if (this.steps == null || this.steps.isEmpty()
				|| this.steps.stream().anyMatch(step -> step == null || step.id() == null || step.id().isBlank())
				|| distinct(this.steps, Step::id) < this.steps.size()) {
			throw new Refused("steps");
		}
		return this.steps.stream().map(step -> new Step(step.id(), required(step.text(), "steps"))).toList();
	}

	private static <T> long distinct(List<T> all, Function<T, ?> key) {
		return all.stream().map(key).distinct().count();
	}

	private static String required(String text, String code) {
		String checked = optional(text, code);
		if (checked == null) {
			throw new Refused(code);
		}
		return checked;
	}

	private static String optional(String text, String code) {
		if (text == null || text.isBlank()) {
			return null;
		}
		if (text.strip().length() > TEXT) {
			throw new Refused(code);
		}
		return text.strip();
	}

	static <E extends Enum<E>> E oneOf(E[] values, String name, String code) {
		for (E value : values) {
			if (value.name().equals(name)) {
				return value;
			}
		}
		throw new Refused(code);
	}

}
