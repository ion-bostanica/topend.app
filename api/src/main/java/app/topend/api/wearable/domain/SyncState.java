package app.topend.api.wearable.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Set;

/**
 * Where the sync stands. It tells that there is a key, never the key (R111).
 *
 * @param connected whether a key is saved
 * @param lastDay the last day of the key
 * @param firstDay the day the sync goes back to; it stays when the key is removed
 * @param stoppedBy null while the sync is not stopped; only a first day starts it again (R122)
 * @param trouble how the last run failed, null when it did not
 * @param missing the kinds the last run could not read
 * @param againAt when the sync tries again by itself
 * @param lastSyncAt the last sync that worked
 * @param morningOf the last day whose morning sync has run
 */
public record SyncState(boolean connected, LocalDate lastDay, LocalDate firstDay, StoppedBy stoppedBy,
		Trouble trouble, Set<WatchKind> missing, Instant againAt, Instant lastSyncAt, LocalDate morningOf) {

	public static final SyncState NEVER_CONNECTED = new SyncState(false, null, null, null, null, Set.of(), null, null,
			null);

	public enum StoppedBy {

		erase, restore

	}

	public enum Trouble {

		refused, unreachable, limited, part

	}

	/**
	 * How a run ended.
	 *
	 * @param workedAt null leaves the last sync that worked as it is
	 * @param morningOf null leaves the last morning sync as it is
	 */
	public record End(Trouble trouble, Set<WatchKind> missing, Instant againAt, Instant workedAt,
			LocalDate morningOf) {

		public End {
			missing = Set.copyOf(missing);
		}

	}

	public SyncState {
		missing = Set.copyOf(missing);
	}

	public boolean stopped() {
		return this.stoppedBy != null;
	}

}
