package app.topend.api.wearable.application;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.domain.WatchKey;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * Every write of a run and every change of the sync's state goes through here, one at a time in the
 * order asked. After a stop or a change of the key has answered, a run that began before it saves
 * nothing more (R122, R127). A caller that leaves does not stop its write.
 */
@Component
public class SyncGate {

	private final SyncStateStore state;

	private final AtomicReference<CompletableFuture<Void>> last = new AtomicReference<>(
			CompletableFuture.completedFuture(null));

	private volatile long closed;

	public SyncGate(SyncStateStore state) {
		this.state = state;
	}

	/**
	 * What a run may read and save with.
	 *
	 * @param closed how often the gate had closed when the run began, so that a sync that was stopped
	 * and started again does not let an earlier run in
	 */
	public record Pass(WatchKey key, long closed) {
	}

	/** For the start of a run; empty when the sync is stopped or has no key. */
	public Mono<Pass> pass() {
		return oneAtATime(open());
	}

	/** Answers false, and does not write, when the pass no longer counts. */
	public Mono<Boolean> write(Pass pass, Mono<Void> write) {
		return oneAtATime(open().filter(pass::equals)
			.flatMap(open -> write.thenReturn(true))
			.defaultIfEmpty(false));
	}

	/** For a change after which the runs that began before it save nothing more. */
	Mono<Void> close(Mono<Void> change) {
		return oneAtATime(Mono.defer(() -> {
			this.closed++;
			return change;
		}));
	}

	/** For a change that leaves a run going. */
	Mono<Void> change(Mono<Void> change) {
		return oneAtATime(change);
	}

	private Mono<Pass> open() {
		return this.state.state()
			.filter(state -> !state.stopped())
			.flatMap(state -> this.state.key())
			.map(key -> new Pass(key, this.closed));
	}

	private <T> Mono<T> oneAtATime(Mono<T> work) {
		return Mono.defer(() -> {
			CompletableFuture<Void> ended = new CompletableFuture<>();
			CompletableFuture<Void> before = this.last.getAndSet(ended);
			CompletableFuture<T> result = Mono.fromFuture(before, true)
				.then(work)
				.doFinally(signal -> ended.complete(null))
				.toFuture();
			return Mono.fromFuture(result, true);
		});
	}

}
