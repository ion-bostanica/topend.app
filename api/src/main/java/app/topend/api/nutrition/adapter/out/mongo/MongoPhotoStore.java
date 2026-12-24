package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.port.out.PhotoStore;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

@Component
public class MongoPhotoStore implements PhotoStore, Records {

	static final String COLLECTION = "photos";

	private final ReactiveMongoTemplate mongo;

	private final Clock clock = Clock.systemUTC();

	public MongoPhotoStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<String> save(byte[] photo) {
		return Mono.fromCallable(() -> PhotoReducer.reduce(photo))
			.subscribeOn(Schedulers.boundedElastic())
			.flatMap(jpeg -> this.mongo.insert(new StoredPhoto(UUID.randomUUID().toString(), "image/jpeg", jpeg,
					this.clock.instant()), COLLECTION))
			.map(StoredPhoto::id);
	}

	@Override
	public Mono<byte[]> find(String id) {
		return this.mongo.findById(id, StoredPhoto.class, COLLECTION).map(StoredPhoto::jpeg);
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.meals;
	}

	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind(COLLECTION, COLLECTION, List.of("createdAt"),
				this.mongo.findAll(StoredPhoto.class, COLLECTION)
					.map(photo -> new Photo(photo.id(), photo.jpeg())),
				this.mongo.remove(new Query(), COLLECTION).map(DeleteResult::getDeletedCount), true));
	}

	record StoredPhoto(String id, String contentType, byte[] jpeg, Instant createdAt) {

	}

}
