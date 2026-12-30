package app.topend.api.wearable.application.port.in;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.WatchKey;
import reactor.core.publisher.Mono;

/**
 * Connects the watch's maker and steers the sync. Without a profile everything but removing the key
 * ends with {@link NotNow} {@code noZone}, and nothing is fetched (R124).
 */
public interface SyncUseCase {

	Mono<Standing> standing();

	/** Why no new nights and activities arrive; empty while they do, or while a run only failed. */
	Mono<WhyStopped> whyStopped();

	/**
	 * Checks a key and saves it only when it is accepted (R110).
	 *
	 * @param firstDay connects and starts the sync; null for another key, which starts no stopped sync
	 */
	Mono<Standing> enterKey(WatchKey key, LocalDate lastDay, LocalDate firstDay);

	/** Also when there is none. */
	Mono<Void> removeKey();

	/** Goes further back, or starts a stopped sync (R113, R122). */
	Mono<Standing> goBackTo(LocalDate firstDay);

	Mono<Standing> syncNow();

	/** Fetches one day from the first day up to today anew, also a complete one (R125). */
	Mono<Standing> fetchAgain(LocalDate date);

	/** Answers at once; what is fetched goes on behind it. */
	Mono<Void> startWhenDue();

	/**
	 * @param today in the owner's zone
	 * @param reachedDay how far back an open first fetch has come, null when none is open
	 * @param fetching the days asked for by {@link #fetchAgain} that are not saved yet
	 * @param hasRecords whether a night or an activity is saved
	 */
	record Standing(LocalDate today, ZoneId zone, SyncState sync, LocalDate reachedDay, boolean running,
			List<LocalDate> fetching, boolean hasRecords) {
	}

	enum WhyStopped {

		notConnected, keyRefused,

		/** Stopped by a restore, or by an erase whose records are back. */
		stopped,

		/** Stopped by an erase, and no record is there since. */
		erased

	}

	/** The code of what stands in the way. */
	abstract class Problem extends RuntimeException {

		private final String code;

		Problem(String code) {
			super(code);
			this.code = code;
		}

		public String code() {
			return this.code;
		}

	}

	/** Not possible as the sync stands. */
	final class NotNow extends Problem {

		public NotNow(String code) {
			super(code);
		}

	}

	/** An entry that cannot be taken, or a key that is not accepted. */
	final class Invalid extends Problem {

		public Invalid(String code) {
			super(code);
		}

	}

	/** The key could not be checked. */
	final class Unreachable extends Problem {

		public Unreachable() {
			super("unreachable");
		}

	}

}
