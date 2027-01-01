package app.topend.api.planning.adapter.in.web;

import app.topend.api.planning.application.port.in.PlanAsk;
import app.topend.api.planning.application.port.in.PlanRequestsUseCase;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/** Asks for a week or a day plan (R48, R160, R166); {@link OverviewController} tells what came of it. */
@RestController
public class PlanRequestsController {

	private final PlanRequestsUseCase requests;

	public PlanRequestsController(PlanRequestsUseCase requests) {
		this.requests = requests;
	}

	/** 201 for a new request, 200 for one that was there: the same id, or one of the kind still being written. */
	@PostMapping(value = "/planning/requests", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<OverviewController.RequestAnswer>> ask(@RequestBody PlanAsk ask, Authentication owner) {
		return this.requests.ask(ask, owner.getName())
			.map(asking -> ResponseEntity.status(asking.there() ? HttpStatus.OK : HttpStatus.CREATED)
				.body(OverviewController.RequestAnswer.of(asking.request())));
	}

}
