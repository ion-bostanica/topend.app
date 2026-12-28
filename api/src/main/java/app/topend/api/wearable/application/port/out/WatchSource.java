package app.topend.api.wearable.application.port.out;

import java.time.Instant;
import java.time.LocalDate;

import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchReading;
import reactor.core.publisher.Mono;

/** Where nights and activities come from. What goes wrong there is an answer, not an error. */
public interface WatchSource {

	Mono<Check> check(WatchKey key);

	/**
	 * Reads at most 31 days.
	 *
	 * @param to may be after {@code today}, for a watch that is already on the next day
	 * @param today the day in the owner's zone
	 */
	Mono<Answer> read(WatchKey key, LocalDate from, LocalDate to, LocalDate today);

	sealed interface Check permits Accepted, Refused, Unreachable, Limited {
	}

	sealed interface Answer permits Read, Refused, Unreachable, Limited {
	}

	record Accepted() implements Check {
	}

	record Read(WatchReading reading) implements Answer {
	}

	/** The key is not, or no longer, accepted. */
	record Refused() implements Check, Answer {
	}

	/** No usable answer to the key, or to any kind. */
	record Unreachable() implements Check, Answer {
	}

	/** Too many requests; none may be sent before {@code until} (R116). */
	record Limited(Instant until) implements Check, Answer {
	}

}
