package app.topend.api.nutrition.domain.targets;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;

/**
 * A standing fast: it starts every week on {@code startDay} at {@code startTime} local time and
 * lasts {@code hours} elapsed hours, so a clock change inside it moves its local end (decision 28).
 */
public record FastingWindow(DayOfWeek startDay, LocalTime startTime, int hours) {

	public static final int MAX_HOURS = 7 * 24;

	public FastingWindow {
		if (startDay == null || startTime == null) {
			throw new IllegalArgumentException("startDay and startTime are required");
		}
		if (hours < 1 || hours > MAX_HOURS) {
			throw new IllegalArgumentException("hours must be 1 to " + MAX_HOURS);
		}
	}

	/** True when one occurrence of the window covers the whole local day {@code date} in {@code zone}. */
	public boolean covers(LocalDate date, ZoneId zone) {
		Instant dayStart = date.atStartOfDay(zone).toInstant();
		Instant dayEnd = date.plusDays(1).atStartOfDay(zone).toInstant();
		LocalDate occurrence = date.with(TemporalAdjusters.previousOrSame(this.startDay));
		for (int week = 0; week <= MAX_HOURS / (7 * 24) + 1; week++) {
			Instant start = occurrence.minusWeeks(week).atTime(this.startTime).atZone(zone).toInstant();
			Instant end = start.plusSeconds(this.hours * 3600L);
			if (!start.isAfter(dayStart) && !end.isBefore(dayEnd)) {
				return true;
			}
		}
		return false;
	}

}
