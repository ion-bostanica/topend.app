package app.topend.api.goals.application.port.in;

/**
 * A saved version or end.
 *
 * @param id the goal or habit
 * @param repeated the record was there already
 */
public record Saved(String id, String versionId, boolean repeated) {
}
