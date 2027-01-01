package app.topend.api.planning.application.port.in;

import app.topend.api.planning.domain.PlanRequest;
import reactor.core.publisher.Mono;

/** Asks for a plan, which is then written without the caller (R48, R160, R166). */
public interface PlanRequestsUseCase {

	/**
	 * Saves the request and starts to write. While a plan of the kind is written, that request is the
	 * answer; without a goal or habit a plan may serve it ends in {@link NoAim}.
	 */
	Mono<Asking> ask(PlanAsk ask, String author);

	/** @param there whether the request was there already */
	record Asking(PlanRequest request, boolean there) {
	}

}
