package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;

import app.topend.api.planning.domain.Aim.Kind;

/** Invented days for the tests of plans: the week of Monday 4 January 2027. */
final class Week {

	static final LocalDate MON = LocalDate.of(2027, 1, 4);

	static final LocalDate TUE = MON.plusDays(1);

	static final LocalDate WED = MON.plusDays(2);

	static final LocalDate THU = MON.plusDays(3);

	static final LocalDate FRI = MON.plusDays(4);

	static final LocalDate SAT = MON.plusDays(5);

	static final LocalDate SUN = MON.plusDays(6);

	static final Aim GOAL = new Aim(Kind.goal, "goal-1");

	static final PlannedSession EASY = easy("18:00", 40);

	static final PlannedSession HARD = hard("18:00", 60);

	private Week() {
	}

	static PlannedSession easy(String start, int minutes) {
		return new PlannedSession(LocalTime.parse(start), "Run", minutes, Effort.easy, "Invented.", GOAL);
	}

	static PlannedSession hard(String start, int minutes) {
		return new PlannedSession(LocalTime.parse(start), "Intervals", minutes, Effort.hard, "Invented.", GOAL);
	}

	static Days day(LocalDate date, PlannedSession... sessions) {
		return Days.of(Map.of(date, List.of(sessions)));
	}

	/** Days in a row: H is a hard one, E an easy one, R a rest day and - one without a plan. */
	static Days days(LocalDate first, String types) {
		Days days = Days.NONE;
		for (int i = 0; i < types.length(); i++) {
			LocalDate date = first.plusDays(i);
			days = switch (types.charAt(i)) {
				case 'H' -> days.with(day(date, HARD));
				case 'E' -> days.with(day(date, EASY));
				case 'R' -> days.with(day(date));
				default -> days;
			};
		}
		return days;
	}

}
