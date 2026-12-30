package app.topend.api.nutrition.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.weight.WeighIn;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code weigh_ins} is append-only: a changed, moved or removed weigh-in is a document of its own (R129). */
@Component
public class MongoWeighInStore implements WeighInStore, Records {

	static final String WEIGH_INS = "weigh_ins";

	private final ReactiveMongoTemplate mongo;

	public MongoWeighInStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Boolean> add(WeighIn weighIn) {
		return this.mongo.insert(weighIn, WEIGH_INS)
			.thenReturn(true)
			.onErrorResume(DuplicateKeyException.class, taken -> Mono.just(false));
	}

	@Override
	public Flux<WeighIn> all() {
		return this.mongo.find(new Query().with(Sort.by("savedAt", "_id")), WeighIn.class, WEIGH_INS);
	}

	/** Erased with the targets, which rest on them (R151). */
	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.targets;
	}

	@Override
	public Mono<Live> live() {
		return this.mongo.exists(new Query(), WEIGH_INS).map(Live::ofBodyData);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("weighIns", WEIGH_INS, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), WEIGH_INS).map(DeleteResult::getDeletedCount)));
	}

}
