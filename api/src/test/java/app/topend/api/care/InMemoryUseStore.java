package app.topend.api.care;

import java.util.Comparator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import app.topend.api.care.application.port.out.UseStore;
import app.topend.api.care.domain.Use;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps records as MongoUseStore does: by id, never replaced, read in the order they were saved. */
class InMemoryUseStore implements UseStore {

	final Map<String, Use> records = new ConcurrentHashMap<>();

	@Override
	public Mono<Boolean> add(Use use) {
		return Mono.fromSupplier(() -> this.records.putIfAbsent(use.id(), use) == null);
	}

	@Override
	public Mono<Use> find(String id) {
		return Mono.fromSupplier(() -> this.records.get(id));
	}

	@Override
	public Flux<Use> ofUse(String useId) {
		return all().filter(use -> use.useId().equals(useId));
	}

	@Override
	public Flux<Use> all() {
		return Flux.defer(() -> Flux.fromStream(this.records.values()
			.stream()
			.sorted(Comparator.comparing(Use::savedAt).thenComparing(Use::id))));
	}

}
