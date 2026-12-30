package app.topend.api.goals;

import java.time.Instant;
import java.util.Comparator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;

import app.topend.api.goals.application.port.out.RecordStore;
import app.topend.api.goals.domain.Entry;
import app.topend.api.goals.domain.Version;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps records as the Mongo stores do: by id, never replaced, read in the order they were saved. */
class InMemoryRecordStore<R> implements RecordStore<R> {

	final Map<String, R> records = new ConcurrentHashMap<>();

	private final Function<R, String> id;

	private final Function<R, String> of;

	private final Function<R, Instant> savedAt;

	private InMemoryRecordStore(Function<R, String> id, Function<R, String> of, Function<R, Instant> savedAt) {
		this.id = id;
		this.of = of;
		this.savedAt = savedAt;
	}

	static <V extends Version> InMemoryRecordStore<V> ofVersions() {
		return new InMemoryRecordStore<>(Version::id, Version::of, Version::savedAt);
	}

	static <E extends Entry> InMemoryRecordStore<E> ofEntries() {
		return new InMemoryRecordStore<>(Entry::id, Entry::of, Entry::savedAt);
	}

	@Override
	public Mono<Boolean> add(R record) {
		return Mono.fromSupplier(() -> this.records.putIfAbsent(this.id.apply(record), record) == null);
	}

	@Override
	public Mono<R> find(String id) {
		return Mono.fromSupplier(() -> this.records.get(id));
	}

	@Override
	public Flux<R> of(String id) {
		return all().filter(record -> this.of.apply(record).equals(id));
	}

	@Override
	public Flux<R> all() {
		return Flux.defer(() -> Flux.fromStream(
				this.records.values().stream().sorted(Comparator.comparing(this.savedAt).thenComparing(this.id))));
	}

}
