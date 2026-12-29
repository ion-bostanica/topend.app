package app.topend.api.wearable.application.port.out;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;

import app.topend.api.wearable.domain.SavedDay;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** One record per calendar day of the watch. */
public interface WatchDayStore {

	Flux<SavedDay> between(LocalDate from, LocalDate to);

	/** The days between that have a record. */
	Flux<LocalDate> dates(LocalDate from, LocalDate to);

	/** The days with a record that are not complete, newest first. */
	Flux<LocalDate> incomplete();

	/**
	 * The days up to {@code last} with a night whose Body Battery lacks a value that the maker was not
	 * asked for yet, newest first.
	 */
	Flux<SavedDay> withoutBattery(LocalDate last);

	/** Whether the maker held data from the watch for a day after {@code date}. */
	Mono<Boolean> watchDataAfter(LocalDate date);

	/** Whether any night is saved. */
	Mono<Boolean> anyNight();

	/** Replaces the record of each day. */
	Mono<Void> save(Collection<SavedDay> days);

	/** Marks every day saved after {@code instant} as not complete. */
	Mono<Void> reopenSavedAfter(Instant instant);

}
