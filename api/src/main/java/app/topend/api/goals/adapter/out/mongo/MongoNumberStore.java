package app.topend.api.goals.adapter.out.mongo;

import app.topend.api.goals.domain.TypedNumber;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;

/** {@code goal_numbers}: every typed number, its changes and its removal (R131). */
@Component
public class MongoNumberStore extends MongoRecords<TypedNumber> {

	public MongoNumberStore(ReactiveMongoTemplate mongo) {
		super(mongo, TypedNumber.class, "goal_numbers", "goalNumbers", "goalId");
	}

}
