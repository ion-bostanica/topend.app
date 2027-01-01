package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.time.LocalTime;

/**
 * A night with its recovery measures; what the watch did not measure is null.
 *
 * @param date the day it ended on
 * @param from by the owner's clock, as is {@code to}
 * @param hrvLow the lower end of the usual range of the heart rate variability
 */
public record Slept(LocalDate date, LocalTime from, LocalTime to, Integer deepMin, Integer lightMin, Integer remMin,
		Integer awakeMin, Integer score, Integer napMin, Integer hrvMs, Integer hrvLow, Integer hrvHigh,
		Integer batteryAtBedtime, Integer batteryOnWaking, Integer restingHeartRate) {
}
