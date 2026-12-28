package app.topend.api.wearable.domain;

/**
 * Heart rate variability of a night in milliseconds.
 *
 * @param status the watch's own word, kept as it is; a word the service does not know is no error
 */
public record Hrv(Integer lastNight, Integer balancedLow, Integer balancedHigh, String status) {
}
