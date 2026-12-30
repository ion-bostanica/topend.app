package app.topend.api.goals.adapter.out.mongo;

import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.SavedHabit;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code habit_versions}: every version, end and removal of a habit (R136, R143). */
@Component
public class MongoHabitStore extends MongoRecords<HabitVersion> {

	public MongoHabitStore(ReactiveMongoTemplate mongo) {
		super(mongo, HabitVersion.class, "habit_versions", "habitVersions", "habitId");
	}

	@Override
	public Mono<Live> live() {
		return all().collectList()
			.map(saved -> Live.ofHabits(SavedHabit.all(saved).stream().map(SavedHabit::name).toList()));
	}

}
