package app.topend.api.goals.application.port.out;

import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Records of one kind, only ever added, read in the order they were saved. */
public interface RecordStore<R> {

	/** False when a record with this id is there already; it stays as it was. */
	Mono<Boolean> add(R record);

	Mono<R> find(String id);

	/** The records of one goal or habit. */
	Flux<R> of(String id);

	Flux<R> all();

}
