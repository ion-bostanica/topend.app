package app.topend.api.planning.domain;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

/**
 * What the settings fix for every week.
 *
 * @param week the day type of each weekday, Monday first; a confirmed plan goes before it
 */
public record Fixed(List<DayType> week, List<Fast> fasts) {

	/** A fasting window that starts every week on {@code day}. */
	public record Fast(DayOfWeek day, LocalTime start, int hours) {
	}

}
