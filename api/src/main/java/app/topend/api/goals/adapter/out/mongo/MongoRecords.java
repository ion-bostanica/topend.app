package app.topend.api.goals.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.goals.application.port.out.RecordStore;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** One append-only collection of the part {@code goals}: a change is a document of its own (ADR 0017). */
abstract class MongoRecords<R> implements RecordStore<R>, Records {

	private final ReactiveMongoTemplate mongo;

	private final Class<R> type;

	private final String collection;

	private final String kind;

	private final String owner;

	/**
	 * @param kind its name in the export and the erase count
	 * @param owner the field with the id of the goal or habit
	 */
	MongoRecords(ReactiveMongoTemplate mongo, Class<R> type, String collection, String kind, String owner) {
		this.mongo = mongo;
		this.type = type;
		this.collection = collection;
		this.kind = kind;
		this.owner = owner;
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
	public Flux<R> of(String id) {
		return saved(Query.query(Criteria.where(this.owner).is(id)));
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
		return Part.goals;
	}

	/** The owner sees entries only with their goal or habit, which the stores of the versions name. */
	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind(this.kind, this.collection, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), this.collection).map(DeleteResult::getDeletedCount)));
	}

}
