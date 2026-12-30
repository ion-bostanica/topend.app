package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.List;

/**
 * One week of a habit, from Monday to Sunday (R139).
 *
 * @param done the days that held, or the amount of the week so far
 * @param wanted the days or the amount the condition of that week asks
 * @param left the days that can still add to it; for an amount, today and the days after it
 */
public record Week(LocalDate monday, State state, Condition condition, double done, double wanted, int left,
		List<Day> days) {

	public enum State {

		kept, missed, running, notEnoughData

	}

	/** One day of the week; for a weekly amount {@code held} says that the day added to it. */
	public record Day(LocalDate date, Mark mark) {
	}

	public enum Mark {

		held, failed, unknown, open

	}

}
