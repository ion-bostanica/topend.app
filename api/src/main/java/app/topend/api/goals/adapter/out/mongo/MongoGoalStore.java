package app.topend.api.goals.adapter.out.mongo;

import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.SavedGoal;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code goal_versions}: every version, end and removal of a goal (R135, R136). */
@Component
public class MongoGoalStore extends MongoRecords<GoalVersion> {

	public MongoGoalStore(ReactiveMongoTemplate mongo) {
		super(mongo, GoalVersion.class, "goal_versions", "goalVersions", "goalId");
	}

	@Override
	public Mono<Live> live() {
		return all().collectList()
			.map(saved -> Live.ofGoals(SavedGoal.all(saved).stream().map(SavedGoal::name).toList()));
	}

}
