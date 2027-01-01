package app.topend.api.planning.domain;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.SortedSet;
import java.util.TreeSet;

/** One rule of the owner for their plans: four types the app checks (R170), and guidance it does not. */
public sealed interface Rule {

	/** The id of the rule, the same in all its versions. */
	String id();

	/** The rule as the owner reads it. */
	String words();

	/** Whether the app checks it, or only the AI reads it (R49). */
	default boolean checked() {
		return true;
	}

	record NoTwoHardDays(String id) implements Rule {

		@Override
		public String words() {
			return "No two hard days in a row";
		}

	}

	/**
	 * Rest days.
	 *
	 * @param least the least number a week, or 0 when only weekdays are fixed
	 * @param always the weekdays that are always free, or none
	 */
	record RestDays(String id, int least, SortedSet<DayOfWeek> always) implements Rule {

		public RestDays {
			always = sorted(always);
			if (least < 0 || least > 7 || least == 0 && always.isEmpty()) {
				throw new IllegalArgumentException("rest days need a number from 1 to 7 or a weekday");
			}
		}

		@Override
		public String words() {
			List<String> parts = new ArrayList<>();
			if (this.least > 0) {
				parts.add("at least " + this.least + " a week");
			}
			if (!this.always.isEmpty()) {
				parts.add("always " + named(this.always));
			}
			return "Rest days: " + String.join(", and ", parts);
		}

	}

	record MostSessions(String id, int most) implements Rule {

		public MostSessions {
			if (most < 1) {
				throw new IllegalArgumentException("a largest number of sessions is at least 1");
			}
		}

		@Override
		public String words() {
			return "At most " + this.most + (this.most == 1 ? " session" : " sessions") + " a week";
		}

	}

	/**
	 * No session between two times.
	 *
	 * @param to a time that is not after {@code from} is one of the next day
	 * @param on the weekdays the window starts on
	 */
	record NoSessionBetween(String id, LocalTime from, LocalTime to, SortedSet<DayOfWeek> on) implements Rule {

		public NoSessionBetween {
			on = sorted(on);
			if (from.equals(to) || on.isEmpty()) {
				throw new IllegalArgumentException("a window needs two times and a weekday");
			}
		}

		boolean overMidnight() {
			return this.from.isAfter(this.to);
		}

		@Override
		public String words() {
			return "No session between " + this.from + " and " + this.to + ", on "
					+ (this.on.size() == 7 ? "every day" : named(this.on));
		}

	}

	/** Free text for the AI, never checked by the app. */
	record Guidance(String id, String words) implements Rule {

		@Override
		public boolean checked() {
			return false;
		}

	}

	private static SortedSet<DayOfWeek> sorted(Collection<DayOfWeek> days) {
		return Collections.unmodifiableSortedSet(new TreeSet<>(days));
	}

	/** Three or more weekdays in a row as a span, others one by one. */
	private static String named(SortedSet<DayOfWeek> days) {
		List<String> names = days.stream().map(day -> day.getDisplayName(TextStyle.FULL, Locale.ENGLISH)).toList();
		int last = names.size() - 1;
		if (last > 1 && days.last().getValue() - days.first().getValue() == last) {
			return names.getFirst() + " to " + names.getLast();
		}
		return last == 0 ? names.getFirst()
				: String.join(", ", names.subList(0, last)) + " and " + names.getLast();
	}

}
