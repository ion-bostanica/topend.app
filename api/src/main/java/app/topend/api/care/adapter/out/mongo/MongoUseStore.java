package app.topend.api.care.adapter.out.mongo;

import java.util.List;

import app.topend.api.care.application.port.out.UseStore;
import app.topend.api.care.domain.Use;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code care_uses} is append-only: a changed or removed use is a document of its own (R93). */
@Component
public class MongoUseStore implements UseStore, Records {

	static final String USES = "care_uses";

	private final ReactiveMongoTemplate mongo;

	public MongoUseStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Boolean> add(Use use) {
		return this.mongo.insert(use, USES)
			.thenReturn(true)
			.onErrorResume(DuplicateKeyException.class, taken -> Mono.just(false));
	}

	@Override
	public Mono<Use> find(String id) {
		return this.mongo.findById(id, Use.class, USES);
	}

	@Override
	public Flux<Use> ofUse(String useId) {
		return saved(Query.query(Criteria.where("useId").is(useId)));
	}

	@Override
	public Flux<Use> all() {
		return saved(new Query());
	}

	private Flux<Use> saved(Query query) {
		return this.mongo.find(query.with(Sort.by("savedAt", "_id")), Use.class, USES);
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.care;
	}

	/** The owner sees these only with their plan, which the plan store names. */
	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("careUses", USES, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), USES).map(DeleteResult::getDeletedCount)));
	}

}
