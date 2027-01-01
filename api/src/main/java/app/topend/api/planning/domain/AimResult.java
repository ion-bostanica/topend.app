package app.topend.api.planning.domain;

/**
 * An active goal or habit with its result, in words for the AI.
 *
 * @param name what the owner calls it, or what it is measured in
 * @param asks what it asks for
 * @param result how it goes
 */
public record AimResult(Aim aim, String name, String asks, String result) {
}
