package app.topend.api.planning.application.port.in;

/**
 * A saved version.
 *
 * @param id the rule or plan
 * @param repeated the record was there already
 */
public record Saved(String id, String versionId, boolean repeated) {
}
