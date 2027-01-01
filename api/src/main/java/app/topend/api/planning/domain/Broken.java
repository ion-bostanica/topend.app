package app.topend.api.planning.domain;

/**
 * A rule a plan breaks.
 *
 * @param why the days or sessions that break it, in one or two sentences
 */
public record Broken(Rule rule, String why) {
}
