package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.weight.WeighIn;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every record of every weigh-in; none is ever changed (ADR 0017). */
public interface WeighInStore {

	/** Appends a record; false, and nothing is saved, when its id is taken. */
	Mono<Boolean> add(WeighIn weighIn);

	/** Every record in the order they were saved. */
	Flux<WeighIn> all();

}
