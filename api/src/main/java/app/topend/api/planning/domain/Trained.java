package app.topend.api.planning.domain;

import java.time.LocalDateTime;

/**
 * A recorded activity; what the watch did not measure is null.
 *
 * @param kind the watch's own word
 * @param start by the clock where it began
 * @param kcal without its resting part
 */
public record Trained(LocalDateTime start, String kind, Long seconds, Double meters, Integer kcal,
		Integer averageHeartRate, Integer highestHeartRate, Double load, Double aerobicEffect,
		Double anaerobicEffect) {
}
