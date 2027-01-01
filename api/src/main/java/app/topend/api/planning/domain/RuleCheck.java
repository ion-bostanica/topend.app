package app.topend.api.planning.domain;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;

import app.topend.api.planning.domain.Rule.Guidance;
import app.topend.api.planning.domain.Rule.MostSessions;
import app.topend.api.planning.domain.Rule.NoSessionBetween;
import app.topend.api.planning.domain.Rule.NoTwoHardDays;
import app.topend.api.planning.domain.Rule.RestDays;

/** Checks a plan together with the confirmed days around it (R171). */
public final class RuleCheck {

	private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.ENGLISH);

	private final Days plan;

	private final Days before;

	private final Days after;

	private final List<LocalDate> mondays;

	private RuleCheck(Days plan, Days confirmed) {
		this.plan = plan;
		this.before = confirmed;
		this.after = confirmed.with(plan);
		this.mondays = plan.dates()
			.stream()
			.map(date -> date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)))
			.distinct()
			.toList();
	}

	/**
	 * The rules a plan breaks or makes worse than they stood, in the owner's order, so the first is the
	 * one to name (R173).
	 *
	 * @param plan the new or changed days
	 * @param confirmed what is confirmed now, on the days of the plan and around them
	 * @param rules in the owner's order; guidance is passed over
	 */
	public static List<Broken> broken(Days plan, Days confirmed, List<Rule> rules) {
		RuleCheck check = new RuleCheck(plan, confirmed);
		return rules.stream().flatMap(rule -> check.why(rule).limit(1).map(why -> new Broken(rule, why))).toList();
	}

	/** The rules the days of a plan break, also where the same days broke them before. */
	public static List<Broken> standing(Days plan, Days confirmed, List<Rule> rules) {
		return broken(plan, confirmed.without(plan.dates()), rules);
	}

	private Stream<String> why(Rule rule) {
		return switch (rule) {
			case NoTwoHardDays _ -> hardPairs();
			case RestDays rest -> Stream.concat(onRestDays(rest), tooFewRestDays(rest));
			case MostSessions most -> tooManySessions(most);
			case NoSessionBetween window -> insideWindow(window);
			case Guidance _ -> Stream.empty();
		};
	}

	private Stream<String> hardPairs() {
		return this.plan.dates()
			.stream()
			.flatMap(date -> Stream.of(date.minusDays(1), date))
			.filter(first -> bothHard(this.after, first) && !bothHard(this.before, first))
			.map(first -> DAY.format(first) + " and " + DAY.format(first.plusDays(1)) + " are both hard.");
	}

	private static boolean bothHard(Days days, LocalDate first) {
		return days.type(first) == DayType.hard && days.type(first.plusDays(1)) == DayType.hard;
	}

	private Stream<String> onRestDays(RestDays rest) {
		return this.plan.dates()
			.stream()
			.filter(date -> rest.always().contains(date.getDayOfWeek()))
			.filter(date -> this.plan.on(date).size() > this.before.on(date).size())
			.map(date -> DAY.format(date) + " has a session.");
	}

	private Stream<String> tooFewRestDays(RestDays rest) {
		return this.mondays.stream()
			.filter(monday -> Rested.in(this.after, monday, rest.least()).missing() > Rested
				.in(this.before, monday, rest.least())
				.missing())
			.map(monday -> Rested.in(this.after, monday, rest.least()).words());
	}

	/**
	 * The rest days of a week.
	 *
	 * @param covered the days of the week that have a plan
	 * @param needed the least number in proportion to the covered days, rounded down
	 */
	private record Rested(int covered, int free, int needed) {

		static Rested in(Days days, LocalDate monday, int least) {
			List<LocalDate> covered = week(monday).filter(days::covers).toList();
			int free = (int) covered.stream().filter(date -> days.type(date) == DayType.rest).count();
			return new Rested(covered.size(), free, least * covered.size() / 7);
		}

		int missing() {
			return Math.max(0, this.needed - this.free);
		}

		String words() {
			String have = switch (this.free) {
				case 0 -> "No day";
				case 1 -> "1 day";
				default -> this.free + " days";
			};
			String of = this.covered == 7 ? "from Monday to Sunday"
					: this.covered == 1 ? "on the 1 day with a plan" : "in the " + this.covered + " days with a plan";
			return have + " without a session " + of + ". The rule needs at least " + this.needed + ".";
		}

	}

	private Stream<String> tooManySessions(MostSessions rule) {
		return this.mondays.stream()
			.filter(monday -> sessions(this.after, monday) > Math.max(rule.most(), sessions(this.before, monday)))
			.map(monday -> sessions(this.after, monday)
					+ " sessions from Monday to Sunday. The rule allows at most " + rule.most() + ".");
	}

	private static int sessions(Days days, LocalDate monday) {
		return week(monday).mapToInt(date -> days.on(date).size()).sum();
	}

	private static Stream<LocalDate> week(LocalDate monday) {
		return monday.datesUntil(monday.plusWeeks(1));
	}

	private Stream<String> insideWindow(NoSessionBetween window) {
		List<String> inside = new ArrayList<>();
		for (LocalDate date : this.plan.dates()) {
			for (PlannedSession session : this.plan.on(date)) {
				if (stoodThere(date, session)) {
					continue;
				}
				String where = session.kind() + " on " + DAY.format(date) + " is at " + session.start() + ", for "
						+ session.minutes() + " minutes.";
				DayOfWeek eve = date.getDayOfWeek().minus(1);
				if (window.on().contains(date.getDayOfWeek()) && meets(session, window, 0)) {
					inside.add(where);
				}
				else if (window.overMidnight() && window.on().contains(eve)
						&& meets(session, window, -PlannedSession.DAY)) {
					inside.add(where + " That time still belongs to "
							+ eve.getDisplayName(TextStyle.FULL, Locale.ENGLISH) + ".");
				}
			}
		}
		return inside.stream();
	}

	/** Whether a session of the same start and length was confirmed there already. */
	private boolean stoodThere(LocalDate date, PlannedSession session) {
		return this.before.on(date)
			.stream()
			.anyMatch(old -> old.start().equals(session.start()) && old.minutes() == session.minutes());
	}

	/** @param shift the minutes from the session's day to the day the window starts on */
	private static boolean meets(PlannedSession session, NoSessionBetween window, int shift) {
		int from = PlannedSession.minuteOf(window.from()) + shift;
		int to = PlannedSession.minuteOf(window.to()) + shift + (window.overMidnight() ? PlannedSession.DAY : 0);
		return session.from() < to && session.to() > from;
	}

}
