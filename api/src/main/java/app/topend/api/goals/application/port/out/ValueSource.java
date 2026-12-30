package app.topend.api.goals.application.port.out;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Set;

import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Source;
import reactor.core.publisher.Mono;

/** One source of values. A screen asks it once for every goal and habit that needs it. */
public interface ValueSource {

	Source source();

	Mono<Found> read(Wanted wanted);

	/** @param measured what the goals and habits are about, all of this source */
	record Wanted(Set<Measured> measured, LocalDate from, LocalDate today, ZoneId zone) {
	}

	/**
	 * @param empty whether the source has no record in the days read, which after an erase tells that
	 * none was saved since
	 */
	record Found(Readings readings, boolean empty) {
	}

}
