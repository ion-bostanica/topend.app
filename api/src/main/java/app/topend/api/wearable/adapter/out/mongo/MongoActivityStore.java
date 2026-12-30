package app.topend.api.wearable.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Set;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.SavedActivity;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.annotation.Id;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code wearable_activities}: one document per activity, with the maker's id. */
@Component
public class MongoActivityStore implements ActivityStore, Records {

	static final String ACTIVITIES = "wearable_activities";

	static final String SOURCE = "garmin";

	private final ReactiveMongoTemplate mongo;

	public MongoActivityStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	/** Dates and local times are text, so that no time zone can move them. */
	record ActivityDocument(@Id String id, String source, String day, String kind, Instant start, String localStart,
			Long seconds, Double meters, Integer kcal, Integer restingKcal, Integer averageHeartRate,
			Integer highestHeartRate, Double load, Double aerobicEffect, Double anaerobicEffect, String effectLabel,
			Instant savedAt) {

		static ActivityDocument of(SavedActivity saved) {
			Activity activity = saved.activity();
			return new ActivityDocument(activity.id(), SOURCE, activity.day().toString(), activity.kind(),
					activity.start(), activity.localStart().toString(), activity.seconds(), activity.meters(),
					activity.kcal(), activity.restingKcal(), activity.averageHeartRate(), activity.highestHeartRate(),
					activity.load(), activity.aerobicEffect(), activity.anaerobicEffect(), activity.effectLabel(),
					saved.savedAt());
		}

		SavedActivity saved() {
			return new SavedActivity(new Activity(this.id, this.kind, this.start, LocalDateTime.parse(this.localStart),
					this.seconds, this.meters, this.kcal, this.restingKcal, this.averageHeartRate,
					this.highestHeartRate, this.load, this.aerobicEffect, this.anaerobicEffect, this.effectLabel),
					this.savedAt);
		}

	}

	@Override
	public Flux<SavedActivity> between(LocalDate from, LocalDate to) {
		return this.mongo
			.find(Query.query(began(from, to)).with(Sort.by("start", "_id")), ActivityDocument.class, ACTIVITIES)
			.map(ActivityDocument::saved);
	}

	@Override
	public Mono<Void> save(Collection<SavedActivity> activities) {
		return Flux.fromIterable(activities)
			.concatMap(activity -> this.mongo.save(ActivityDocument.of(activity), ACTIVITIES))
			.then();
	}

	@Override
	public Mono<Void> removeOthers(LocalDate from, LocalDate to, Set<String> ids) {
		return this.mongo
			.remove(Query.query(began(from, to).and("_id").nin(ids)), ACTIVITIES)
			.then();
	}

	private static Criteria began(LocalDate from, LocalDate to) {
		return Criteria.where("day").gte(from.toString()).lte(to.toString());
	}

	@Override
	public Flux<String> recordedKinds() {
		return this.mongo.findDistinct(Query.query(Criteria.where("kind").ne(null)), "kind", ACTIVITIES, String.class);
	}

	@Override
	public Mono<Boolean> any() {
		return this.mongo.exists(new Query(), ACTIVITIES);
	}

	@Override
	public Part part() {
		return Part.sleep;
	}

	/** The day store counts the days of the activities with its own. */
	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("activities", ACTIVITIES, List.of("savedAt"),
				this.mongo.find(new Query().with(Sort.by("start", "_id")), ActivityDocument.class, ACTIVITIES),
				this.mongo.remove(new Query(), ACTIVITIES).map(DeleteResult::getDeletedCount)));
	}

}
