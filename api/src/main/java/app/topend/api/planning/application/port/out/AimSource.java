package app.topend.api.planning.application.port.out;

import java.util.List;

import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Aims;
import reactor.core.publisher.Mono;

/**
 * The owner's goals and habits. One that is measured by a medication, supplement or routine never comes
 * through here; that there is one is all it tells (R162, R163).
 */
public interface AimSource {

	Mono<Aims> aims();

	/** The active ones with their results, goals first, each in the owner's order. */
	Mono<List<AimResult>> results();

}
