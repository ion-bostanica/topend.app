package app.topend.api.planning.adapter.in.erase;

import java.time.Instant;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.planning.application.PlanRequests;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Ends a plan that is being written before an erase of plans or of everything (R185). */
@Component
public class PlanEraseSteps implements EraseSteps {

	private final PlanRequests requests;

	public PlanEraseSteps(PlanRequests requests) {
		this.requests = requests;
	}

	@Override
	public Part part() {
		return Part.plans;
	}

	@Override
	public Mono<Void> beforeErase(Part asked) {
		return this.requests.endForErase();
	}

	/** A request that was ended comes back as ended. */
	@Override
	public Mono<Void> afterUndo(Instant erasedAt) {
		return Mono.empty();
	}

}
