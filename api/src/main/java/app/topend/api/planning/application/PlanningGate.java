package app.topend.api.planning.application;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicReference;

import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * Every write of rules and plans goes through here, one at a time in the order asked, so that what a
 * write read is still so when it saves (R178). A caller that leaves does not stop its write.
 */
@Component
public class PlanningGate {

	private final AtomicReference<CompletableFuture<Void>> last = new AtomicReference<>(
			CompletableFuture.completedFuture(null));

	<T> Mono<T> write(Mono<T> work) {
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
