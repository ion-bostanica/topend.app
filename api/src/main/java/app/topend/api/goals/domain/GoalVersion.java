package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;

/**
 * One saved record of a goal: a version, its end or its removal. An end and a removal hold only their
 * ids, author and times, an end also its reason.
 *
 * @param from the day its line starts; a version that changes only the name keeps the one before it
 * @param start the value on {@code from}; null where a number is kept and none was sent
 * @param margin the margin to keep the target within; null for a goal that reaches it
 */
public record GoalVersion(String id, String goalId, Action action, Measured measured, String name, Type type,
		LocalDate from, Double start, Double target, LocalDate end, Double margin, Reason reason, LocalDate savedOn,
		String author, Instant savedAt) implements Version {

	public enum Type {

		reach, keep

	}

	@Override
	public String of() {
		return this.goalId;
	}

	static GoalVersion ending(Reason reason, Stamp stamp) {
		return closing(Action.end, reason, stamp);
	}

	static GoalVersion removal(Stamp stamp) {
		return closing(Action.removal, null, stamp);
	}

	private static GoalVersion closing(Action action, Reason reason, Stamp stamp) {
		return new GoalVersion(stamp.id(), stamp.of(), action, null, null, null, null, null, null, null, null, reason,
				stamp.savedOn(), stamp.author(), stamp.savedAt());
	}

	Line line() {
		return new Line(this.from, this.start == null ? this.target : this.start, this.target, this.end, this.margin);
	}

}
