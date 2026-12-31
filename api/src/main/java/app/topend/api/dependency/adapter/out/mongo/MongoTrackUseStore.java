package app.topend.api.dependency.adapter.out.mongo;

import app.topend.api.dependency.domain.Use;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code track_uses}: every logged use, its changes and its removal (R144). */
@Component
public class MongoTrackUseStore extends MongoDependencyRecords<Use> {

	private final MongoTrackStore tracks;

	public MongoTrackUseStore(ReactiveMongoTemplate mongo, MongoTrackStore tracks) {
		super(mongo, Use.class, "track_uses", "trackUses");
		this.tracks = tracks;
	}

	/** The uses of a removed track are on no screen. */
	@Override
	public Mono<Live> live() {
		return Mono.zip(this.tracks.trackIds(), all().collectList())
			.map(saved -> Live.ofPrivateEntries(Use.standing(saved.getT2())
				.stream()
				.filter(use -> saved.getT1().contains(use.trackId()))
				.count()));
	}

}
