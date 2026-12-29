package app.topend.api.wearable.application.port.out;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;

import app.topend.api.wearable.domain.BodyBattery;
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

	/**
	 * Looks elsewhere for the Body Battery that the readings of {@link #read} did not give. It asks for each
	 * day on its own, so it comes after everything else.
	 *
	 * @param gaps within 31 days
	 */
	Mono<Levels> levels(WatchKey key, List<Gap> gaps);

	/** What is missing for the night that ended on the day. */
	record Gap(LocalDate date, boolean atBedtime, boolean onWaking) {
	}

	/**
	 * @param found only what the maker has
	 * @param answered the days with an answer to everything that was missing, also when it held no value
	 * @param ended why the rest was not asked for; null when all was
	 */
	record Levels(Map<LocalDate, BodyBattery> found, Set<LocalDate> answered, Answer ended) {

		public Levels {
			found = Map.copyOf(found);
			answered = Set.copyOf(answered);
		}

	}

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
