package app.topend.api.goals.domain;

import java.time.Instant;
import java.util.List;

/** The owner's order of the active goals or habits: one record per list, the last one saved (R136). */
public record ListOrder(String id, List<String> ids, String author, Instant savedAt) {

	public static final String GOALS = "goals";

	public static final String HABITS = "habits";

}
