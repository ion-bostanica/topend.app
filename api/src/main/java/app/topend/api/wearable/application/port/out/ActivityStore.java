package app.topend.api.wearable.application.port.out;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Set;

import app.topend.api.wearable.domain.SavedActivity;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** One record per activity, by the maker's id. */
public interface ActivityStore {

	/** The activities that began on these days, both included, in the order they began. */
	Flux<SavedActivity> between(LocalDate from, LocalDate to);

	/** Replaces the record of each activity, also when it was on another day. */
	Mono<Void> save(Collection<SavedActivity> activities);

	/** Removes the activities of these days whose id is not among {@code ids}. */
	Mono<Void> removeOthers(LocalDate from, LocalDate to, Set<String> ids);

	/** Every kind among the saved activities, once. */
	Flux<String> recordedKinds();

	/** Whether any activity is saved. */
	Mono<Boolean> any();

}
