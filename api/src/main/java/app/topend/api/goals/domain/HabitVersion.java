package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;

/**
 * One saved record of a habit: a version, its end or its removal. An end and a removal hold only their
 * ids, author and times, an end also its reason.
 *
 * @param text what the owner wants to do; null where the condition says it all
 * @param from the Monday of the first week it holds for
 * @param op whether {@code amount} is the least or the most; null for one ticked by hand and for a plan
 * @param days the days a week it has to hold on; null for a weekly total
 */
public record HabitVersion(String id, String habitId, Action action, Measured measured, String text, LocalDate from,
		Way way, Op op, Double amount, Integer days, Reason reason, LocalDate savedOn, String author,
		Instant savedAt) implements Version {

	/** Whether single days have to hold, or the week has to reach an amount (R138). */
	public enum Way {

		days, week

	}

	public enum Op {

		least, most

	}

	@Override
	public String of() {
		return this.habitId;
	}

	static HabitVersion ending(Reason reason, Stamp stamp) {
		return closing(Action.end, reason, stamp);
	}

	static HabitVersion removal(Stamp stamp) {
		return closing(Action.removal, null, stamp);
	}

	private static HabitVersion closing(Action action, Reason reason, Stamp stamp) {
		return new HabitVersion(stamp.id(), stamp.of(), action, null, null, null, null, null, null, null, reason,
				stamp.savedOn(), stamp.author(), stamp.savedAt());
	}

	/** A tick, and a day on which a plan was done, is worth 1. */
	public Condition condition() {
		if (this.way == Way.week) {
			return new Condition.WeekTotal(this.amount);
		}
		if (this.op == null) {
			return new Condition.OnDays(1.0, null, this.days);
		}
		return new Condition.OnDays(this.op == Op.least ? this.amount : null, this.op == Op.most ? this.amount : null,
				this.days);
	}

}
