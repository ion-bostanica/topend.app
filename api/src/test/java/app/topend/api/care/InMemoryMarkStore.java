package app.topend.api.care;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import app.topend.api.care.application.port.out.MarkStore;
import app.topend.api.care.domain.Mark;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps records as MongoMarkStore does: by id, never replaced, read in the order they were saved. */
class InMemoryMarkStore implements MarkStore {

	final Map<String, Mark> records = new ConcurrentHashMap<>();

	@Override
	public Mono<Boolean> add(Mark mark) {
		return Mono.fromSupplier(() -> this.records.putIfAbsent(mark.id(), mark) == null);
	}

	@Override
	public Mono<Mark> find(String id) {
		return Mono.fromSupplier(() -> this.records.get(id));
	}

	@Override
	public Flux<Mark> between(LocalDate from, LocalDate to) {
		return all().filter(mark -> !mark.date().isBefore(from) && !mark.date().isAfter(to));
	}

	public Flux<Mark> all() {
		return Flux.defer(() -> Flux.fromStream(this.records.values()
			.stream()
			.sorted(Comparator.comparing(Mark::savedAt).thenComparing(Mark::id))));
	}

}
