package app.topend.api.data.domain;

import java.time.Duration;
import java.time.Instant;

/**
 * The newest backup copy outside the server (R107).
 *
 * @param lastCopy when it arrived; null when none has arrived, or when no copies are made
 * @param late whether no copy has arrived for two days
 */
public record BackupCopy(Instant lastCopy, boolean late) {

	static final Duration LATE_AFTER = Duration.ofDays(2);

	public static BackupCopy notMade() {
		return new BackupCopy(null, false);
	}

	public static BackupCopy noneYet() {
		return new BackupCopy(null, true);
	}

	public static BackupCopy arrived(Instant lastCopy, Instant now) {
		return new BackupCopy(lastCopy, !lastCopy.plus(LATE_AFTER).isAfter(now));
	}

}
