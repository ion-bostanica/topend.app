package app.topend.api.wearable.adapter.in.erase;

import java.time.Instant;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.wearable.application.SyncControl;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Stops the sync before an erase of its records, so that nothing comes back by itself (R122, R127). */
@Component
public class SyncEraseSteps implements EraseSteps {

	private final SyncControl sync;

	public SyncEraseSteps(SyncControl sync) {
		this.sync = sync;
	}

	@Override
	public Part part() {
		return Part.sleep;
	}

	@Override
	public Mono<Void> beforeErase(Part asked) {
		return this.sync.stopForErase(asked == Part.all);
	}

	@Override
	public Mono<Void> afterUndo(Instant erasedAt) {
		return this.sync.compareAgain(erasedAt);
	}

}
