package app.topend.api.planning.domain;

import java.time.Instant;
import java.util.List;

/** The owner's order of their rules: one record, the last one saved. */
public record RuleOrder(String id, List<String> ids, String author, Instant savedAt) {

	public static final String RULES = "rules";

}
