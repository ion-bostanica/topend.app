package app.topend.api.planning.application.port.out;

import app.topend.api.planning.domain.PlanRequest;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The plans the owner asked for. */
public interface RequestStore {

	/** Adds the request, or replaces it by its id. */
	Mono<Void> save(PlanRequest request);

	/** In the order they were asked. */
	Flux<PlanRequest> all();

}
