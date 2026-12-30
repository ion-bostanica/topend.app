package app.topend.api.goals.adapter.out.mongo;

import app.topend.api.goals.domain.Tick;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;

/** {@code habit_ticks}: every tick, set or cleared (R140). */
@Component
public class MongoTickStore extends MongoRecords<Tick> {

	public MongoTickStore(ReactiveMongoTemplate mongo) {
		super(mongo, Tick.class, "habit_ticks", "habitTicks", "habitId");
	}

}
