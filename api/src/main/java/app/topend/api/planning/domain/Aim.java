package app.topend.api.planning.domain;

/** The goal or habit a session serves (R51), by its id. */
public record Aim(Kind kind, String id) {

	public enum Kind {

		goal, habit

	}

}
