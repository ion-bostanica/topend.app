package app.topend.api.goals.adapter.out.mongo;

import app.topend.api.goals.domain.Session;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;

/** {@code habit_sessions}: every session added by hand, its changes and its removal (R141). */
@Component
public class MongoSessionStore extends MongoRecords<Session> {

	public MongoSessionStore(ReactiveMongoTemplate mongo) {
		super(mongo, Session.class, "habit_sessions", "habitSessions", "habitId");
	}

}
