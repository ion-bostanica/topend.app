package app.topend.api.care.application.port.out;

import app.topend.api.care.domain.PlanVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every record of every plan; none is ever changed (ADR 0017). */
public interface PlanStore {

	/** Appends a record; false, and nothing is saved, when its id is taken. */
	Mono<Boolean> add(PlanVersion version);

	Mono<PlanVersion> find(String versionId);

	/** One plan's records in the order they were saved. */
	Flux<PlanVersion> ofPlan(String planId);

	/** Every record in the order they were saved. */
	Flux<PlanVersion> all();

}
