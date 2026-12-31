package app.topend.api.dependency.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.dependency.application.port.out.RecordStore;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** One append-only collection of the part {@code dependency}: a change is a document of its own (ADR 0017). */
abstract class MongoDependencyRecords<R> implements RecordStore<R>, Records {

	private final ReactiveMongoTemplate mongo;

	private final Class<R> type;

	private final String collection;

	private final String kind;

	/** @param kind its name in the export and the erase count */
	MongoDependencyRecords(ReactiveMongoTemplate mongo, Class<R> type, String collection, String kind) {
		this.mongo = mongo;
		this.type = type;
		this.collection = collection;
		this.kind = kind;
	}

	@Override
	public Mono<Boolean> add(R record) {
		return this.mongo.insert(record, this.collection)
			.thenReturn(true)
			.onErrorResume(DuplicateKeyException.class, taken -> Mono.just(false));
	}

	@Override
	public Mono<R> find(String id) {
		return this.mongo.findById(id, this.type, this.collection);
	}

	@Override
	public Flux<R> ofTrack(String trackId) {
		return saved(Query.query(Criteria.where("trackId").is(trackId)));
	}

	@Override
	public Flux<R> all() {
		return saved(new Query());
	}

	private Flux<R> saved(Query query) {
		return this.mongo.find(query.with(Sort.by("savedAt", "_id")), this.type, this.collection);
	}

	@Override
	public Part part() {
		return Part.dependency;
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind(this.kind, this.collection, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), this.collection).map(DeleteResult::getDeletedCount)));
	}

}
