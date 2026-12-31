package app.topend.api.dependency.adapter.out.mongo;

import java.util.List;

import app.topend.api.dependency.domain.Track;
import app.topend.api.dependency.domain.TrackVersion;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code track_versions}: every version, end, new start and removal of a track (R158). */
@Component
public class MongoTrackStore extends MongoDependencyRecords<TrackVersion> {

	public MongoTrackStore(ReactiveMongoTemplate mongo) {
		super(mongo, TrackVersion.class, "track_versions", "trackVersions");
	}

	Mono<List<String>> trackIds() {
		return all().collectList().map(saved -> Track.all(saved).stream().map(Track::id).toList());
	}

	/** Never a name: outside its own screen a track is a private entry (R149). */
	@Override
	public Mono<Live> live() {
		return trackIds().map(ids -> Live.ofPrivateEntries(ids.size()));
	}

}
