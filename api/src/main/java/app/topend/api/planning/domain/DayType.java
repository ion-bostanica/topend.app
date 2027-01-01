package app.topend.api.planning.domain;

import java.util.List;

/** What the sessions of a day make of it (R161). */
public enum DayType {

	hard, easy, rest;

	static DayType of(List<PlannedSession> sessions) {
		if (sessions.isEmpty()) {
			return rest;
		}
		return sessions.stream().anyMatch(session -> session.effort() == Effort.hard) ? hard : easy;
	}

}
