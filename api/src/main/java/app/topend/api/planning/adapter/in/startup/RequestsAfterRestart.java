package app.topend.api.planning.adapter.in.startup;

import app.topend.api.planning.application.PlanRequests;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * Ends the plans that were being written when the service stopped, in the background (R167). When it
 * fails the next look at the plans does it.
 */
@Component
public class RequestsAfterRestart {

	private static final Logger log = LoggerFactory.getLogger(RequestsAfterRestart.class);

	private final PlanRequests requests;

	public RequestsAfterRestart(PlanRequests requests) {
		this.requests = requests;
	}

	@EventListener(ApplicationReadyEvent.class)
	void start() {
		Mono.defer(this.requests::all)
			.subscribeOn(Schedulers.boundedElastic())
			.subscribe(_ -> {
			}, failed -> log.warn("Plan requests could not be read ({})", failed.getClass().getSimpleName()));
	}

}
