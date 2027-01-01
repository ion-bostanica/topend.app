package app.topend.api.planning.domain;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;
import java.util.TreeSet;

/**
 * The fields of a rule as they are saved; which of them are set depends on the type (R170).
 *
 * @param least of rest days: the least number a week, or null when only weekdays are fixed
 * @param days of rest days the weekdays that are always free, of a window the ones it starts on
 * @param from the start of a window, as HH:mm
 * @param to its end; one that is not after {@code from} is of the next day
 * @param text guidance in the owner's own words
 */
public record RuleForm(Type type, Integer least, List<DayOfWeek> days, Integer most, String from, String to,
		String text) {

	public enum Type {

		hard, rest, most, window, text;

		/** Whether the owner has at most one rule of this type. */
		public boolean once() {
			return this == hard || this == rest || this == most;
		}

	}

	/** The rule these fields make; fields that make none are an {@link IllegalArgumentException}. */
	public Rule rule(String id) {
		return switch (this.type) {
			case hard -> new Rule.NoTwoHardDays(id);
			case rest -> new Rule.RestDays(id, this.least == null ? 0 : this.least, weekdays());
			case most -> new Rule.MostSessions(id, this.most);
			case window -> new Rule.NoSessionBetween(id, LocalTime.parse(this.from), LocalTime.parse(this.to),
					weekdays());
			case text -> new Rule.Guidance(id, this.text);
		};
	}

	private TreeSet<DayOfWeek> weekdays() {
		return new TreeSet<>(this.days == null ? List.of() : this.days);
	}

}
