package app.topend.api.data.application;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

import reactor.core.publisher.Mono;

/** Runs one move at a time, in the order asked. A caller that leaves does not stop its move. */
class MoveQueue {

	private final AtomicReference<CompletableFuture<Void>> last = new AtomicReference<>(
			CompletableFuture.completedFuture(null));

	<T> Mono<T> run(Mono<T> move) {
		return Mono.defer(() -> {
			CompletableFuture<Void> ended = new CompletableFuture<>();
			CompletableFuture<Void> before = this.last.getAndSet(ended);
			CompletableFuture<T> result = Mono.fromFuture(before, true)
				.then(move)
				.doFinally(signal -> ended.complete(null))
				.toFuture();
			return Mono.fromFuture(result, true);
		});
	}

}
