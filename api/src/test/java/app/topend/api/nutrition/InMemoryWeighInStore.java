package app.topend.api.nutrition;

import java.util.Comparator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.weight.WeighIn;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps records as MongoWeighInStore does: by id, never replaced, read in the order they were saved. */
public class InMemoryWeighInStore implements WeighInStore {

	final Map<String, WeighIn> records = new ConcurrentHashMap<>();

	@Override
	public Mono<Boolean> add(WeighIn weighIn) {
		return Mono.fromSupplier(() -> this.records.putIfAbsent(weighIn.id(), weighIn) == null);
	}

	@Override
	public Flux<WeighIn> all() {
		return Flux.defer(() -> Flux.fromStream(this.records.values()
			.stream()
			.sorted(Comparator.comparing(WeighIn::savedAt).thenComparing(WeighIn::id))));
	}

}
