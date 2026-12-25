package app.topend.api.data.adapter.out.mongo;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Set;

import app.topend.api.data.application.port.out.EraseLedger;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

@Component
public class MongoEraseLedger implements EraseLedger {

	public static final String COLLECTION = "erases";

	private static final List<State> OPEN = Arrays.stream(State.values()).filter(state -> !state.finished()).toList();

	private final ReactiveMongoTemplate mongo;

	public MongoEraseLedger(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Void> save(Erase erase) {
		return this.mongo.insert(erase, COLLECTION).then();
	}

	@Override
	public Mono<Erase> find(String id) {
		return this.mongo.findById(id, Erase.class, COLLECTION);
	}

	@Override
	public Flux<Erase> open() {
		return this.mongo.find(Query.query(Criteria.where("state").in(OPEN)), Erase.class, COLLECTION);
	}

	@Override
	public Mono<Boolean> change(String id, Set<State> from, State to, Instant at) {
		Update update = new Update().set("state", to).set("since", at);
		if (to.finished()) {
			update.unset("author");
		}
		return this.mongo
			.updateFirst(Query.query(Criteria.where("_id").is(id).and("state").in(from)), update, COLLECTION)
			.map(result -> result.getMatchedCount() == 1);
	}

}
