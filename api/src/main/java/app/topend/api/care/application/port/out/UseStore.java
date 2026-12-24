package app.topend.api.care.application.port.out;

import app.topend.api.care.domain.Use;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every record of every logged use; none is ever changed (ADR 0017). */
public interface UseStore {

	/** Appends a record; false, and nothing is saved, when its id is taken. */
	Mono<Boolean> add(Use use);

	Mono<Use> find(String id);

	/** Every record of one use. */
	Flux<Use> ofUse(String useId);

	Flux<Use> all();

}
