package app.topend.api.dependency.application.port.out;

import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Records of one kind, only ever added, read in the order they were saved. */
public interface RecordStore<R> {

	/** False when a record with this id is there already; it stays as it was. */
	Mono<Boolean> add(R record);

	Mono<R> find(String id);

	Flux<R> ofTrack(String trackId);

	Flux<R> all();

}
