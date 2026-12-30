package app.topend.api.goals.domain;

import java.time.LocalDate;

/**
 * A session the watch recorded.
 *
 * @param kind as the watch names it
 * @param minutes null when the watch gave no length
 */
public record Recorded(String id, String kind, LocalDate date, Integer minutes) {
}
