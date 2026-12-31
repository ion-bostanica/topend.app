package app.topend.api.dependency;

import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.function.Function;

import app.topend.api.dependency.application.DependencyService;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Counted;
import app.topend.api.dependency.application.port.out.RecordStore;
import app.topend.api.dependency.domain.Periods;
import app.topend.api.dependency.domain.Runs;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.Use;
import app.topend.api.dependency.domain.UseDraft;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The use cases over stores in memory, with a clock and a zone the test moves. */
class World {

	static final String OWNER = "100000000000000000001";

	static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

	final InMemoryStore<TrackVersion> versions = new InMemoryStore<>(TrackVersion::id, TrackVersion::trackId,
			TrackVersion::savedAt);

	final InMemoryStore<Use> uses = new InMemoryStore<>(Use::id, Use::trackId, Use::savedAt);

	Instant now = at("2026-12-30T12:00");

	ZoneId zone = BERLIN;

	private final InstantSource clock = () -> this.now;

	final DependencyService service = new DependencyService(this.versions, this.uses,
			() -> Mono.justOrEmpty(this.zone), this.clock.withZone(ZoneOffset.UTC));

	/** A moment on the clocks of Berlin. */
	static Instant at(String local) {
		return LocalDateTime.parse(local).atZone(BERLIN).toInstant();
	}

	static TrackDraft stop(String from, Double... own) {
		return new TrackDraft("stop", "Cigarettes", null, at(from), List.of(own), null, null);
	}

	static TrackDraft cut(double max, String per) {
		return new TrackDraft("cut", "Alcohol", "drinks", null, null, max, per);
	}

	void create(String id, TrackDraft draft) {
		this.service.create(id, id + "-1", draft, OWNER).block();
	}

	void use(String track, String id, String at, Double amount) {
		this.service.use(track, new UseDraft(id, null, null, null, at(at), amount, null), OWNER).block();
	}

	void change(String track, String id, String about, String at) {
		this.service.use(track, new UseDraft(id, about, about, null, at(at), null, null), OWNER).block();
	}

	void remove(String track, String id, String about) {
		this.service.use(track, new UseDraft(id, about, about, null, null, null, true), OWNER).block();
	}

	void pass(Duration time) {
		this.now = this.now.plus(time);
	}

	Counted track(String id) {
		return this.service.tracks()
			.block()
			.tracks()
			.stream()
			.filter(counted -> counted.track().id().equals(id))
			.findFirst()
			.orElseThrow();
	}

	Runs runs(String id) {
		return track(id).runs();
	}

	Periods periods(String id) {
		return track(id).periods();
	}

	/** Keeps records as the Mongo stores do: by id, never replaced, read in the order they were saved. */
	static class InMemoryStore<R> implements RecordStore<R> {

		final List<R> records = new ArrayList<>();

		private final Function<R, String> id;

		private final Function<R, String> track;

		private final Function<R, Instant> savedAt;

		InMemoryStore(Function<R, String> id, Function<R, String> track, Function<R, Instant> savedAt) {
			this.id = id;
			this.track = track;
			this.savedAt = savedAt;
		}

		@Override
		public Mono<Boolean> add(R record) {
			return find(this.id.apply(record)).hasElement()
				.map(taken -> !taken && this.records.add(record));
		}

		@Override
		public Mono<R> find(String id) {
			return all().filter(record -> this.id.apply(record).equals(id)).next();
		}

		@Override
		public Flux<R> ofTrack(String trackId) {
			return all().filter(record -> this.track.apply(record).equals(trackId));
		}

		@Override
		public Flux<R> all() {
			return Flux.defer(() -> Flux.fromIterable(this.records.stream()
				.sorted(Comparator.comparing(this.savedAt).thenComparing(this.id))
				.toList()));
		}

	}

}
