package app.topend.api.planning.domain;

/**
 * What the AI took for a plan, also for one that was not shown.
 *
 * @param answers how often it answered
 */
public record Made(String model, int seconds, long tokens, int answers) {
}
