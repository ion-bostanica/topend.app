package app.topend.api.goals.domain;

import java.time.DayOfWeek;
import java.time.LocalDate;

import app.topend.api.device.Refused;
import app.topend.api.goals.domain.HabitVersion.Op;
import app.topend.api.goals.domain.HabitVersion.Way;
import app.topend.api.goals.domain.Version.Action;
import app.topend.api.goals.domain.Version.Stamp;

/**
 * A habit as the form sends it, unchecked; also a change of one, which can leave out the measure. A
 * field that does not belong to the measure or the way of counting is left out, not refused.
 *
 * @param from the Monday it starts to hold: this week's for a new habit, the next one for a change
 * that names none (R143)
 * @param way days or week; a habit ticked by hand or on a plan always counts days
 * @param op least or most
 */
public record HabitDraft(String measure, String kind, String how, String plan, String text, LocalDate from, String way,
		String op, Double amount, Double days) {

	private static final int TEXT = 80;

	HabitVersion first(Stamp stamp) {
		Measured measured = measured().checked();
		if (measured.measure() == Measure.typed) {
			throw new Refused("measure");
		}
		LocalDate monday = Habit.mondayOf(stamp.savedOn());
		if (this.from != null && !this.from.equals(monday)) {
			throw new Refused("from");
		}
		return version(measured, monday, stamp);
	}

	HabitVersion after(HabitVersion latest, Stamp stamp) {
		latest.measured().requireKeptBy(measured());
		LocalDate monday = Habit.mondayOf(stamp.savedOn());
		LocalDate first = this.from == null ? monday.plusWeeks(1) : Fields.date(this.from, "from");
		if (first.getDayOfWeek() != DayOfWeek.MONDAY || first.isBefore(monday)) {
			throw new Refused("from");
		}
		return version(latest.measured(), first, stamp);
	}

	private Measured.Draft measured() {
		return new Measured.Draft(this.measure, this.kind, this.how, this.plan, null);
	}

	private HabitVersion version(Measured measured, LocalDate monday, Stamp stamp) {
		String checkedText = measured.measure() == Measure.tick ? Fields.required(this.text, TEXT, "text")
				: Fields.optional(this.text, TEXT, "text");
		boolean doneOrNot = measured.measure() == Measure.tick || measured.measure() == Measure.plan;
		Way checkedWay = doneOrNot ? Way.days : Fields.oneOf(Way.values(), this.way, "way");
		boolean total = checkedWay == Way.week;
		if (total && !measured.addsUp()) {
			throw new Refused("way");
		}
		Op checkedOp = doneOrNot ? null : Fields.oneOf(Op.values(), this.op, "op");
		if (total && checkedOp == Op.most) {
			throw new Refused("op");
		}
		Double checkedAmount = doneOrNot ? null : measured.checked(this.amount, "amount");
		if (total && !(checkedAmount > 0)) {
			throw new Refused("amount");
		}
		Integer checkedDays = total ? null : Fields.whole(this.days, 1, 7, "days");
		return new HabitVersion(stamp.id(), stamp.of(), Action.version, measured, checkedText, monday, checkedWay,
				checkedOp, checkedAmount, checkedDays, null, stamp.savedOn(), stamp.author(), stamp.savedAt());
	}

}
