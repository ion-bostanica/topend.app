package app.topend.api.planning.application.port.out;

import java.time.LocalDate;

import app.topend.api.planning.domain.TrainingPlanVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every version of every plan, only ever added. */
public interface TrainingPlanStore {

	Mono<Void> add(TrainingPlanVersion version);

	/** In the order they were saved. */
	Flux<TrainingPlanVersion> all();

	/**
	 * The confirms, changes and removals that name a day between, both days included, in the order they
	 * were saved.
	 */
	Flux<TrainingPlanVersion> setting(LocalDate from, LocalDate to);

}
