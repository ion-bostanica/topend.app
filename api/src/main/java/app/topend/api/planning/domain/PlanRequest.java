package app.topend.api.planning.domain;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/**
 * A plan the owner asked for: saved when asked, and once more when it ends.
 *
 * @param id made on the device; the plan that comes of it has the same id
 * @param last the last day, the same as the first for a day plan
 * @param end null while it is written
 * @param ruleId the rule that kept failing, for {@link End#rule}
 * @param planId the plan that was written, for {@link End#written}
 * @param savedAt when it was saved last
 */
public record PlanRequest(String id, PlanKind kind, LocalDate first, LocalDate last, LocalDate askedOn, String zone,
		Instant askedAt, End end, String ruleId, String planId, Made made, String author, Instant savedAt) {

	public enum End {

		written, rule, part, silent, slow, restart, erased

	}

	/** All answers of the AI together may take this long (R167). */
	public static final Duration LONGEST = Duration.ofMinutes(5);

	public boolean running() {
		return this.end == null;
	}

	public boolean overdue(Instant now) {
		return !now.isBefore(this.askedAt.plus(LONGEST));
	}

	/** The time of asking, by the owner's clock. */
	public LocalDateTime askedAtLocal() {
		return LocalDateTime.ofInstant(this.askedAt, ZoneId.of(this.zone));
	}

	public PlanRequest ended(End how, String rule, String plan, Made taken, Instant now) {
		return new PlanRequest(this.id, this.kind, this.first, this.last, this.askedOn, this.zone, this.askedAt, how,
				rule, plan, taken, this.author, now);
	}

}
