package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.port.out.MealStore;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealVersion;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.ReplaceOptions;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * {@code meals} holds each meal's latest version; {@code meal_versions} is append-only and
 * keeps every version, deleted ones included (R85). A single MongoDB node has no transactions, so
 * {@code meals} is written first and decides which version counts; the history only ever gets
 * versions that were stored there. The next write puts back one a failure left out; a deleted meal
 * has no next write, so deleting it again does.
 */
@Component
public class MongoMealStore implements MealStore, Records {

	static final String MEALS = "meals";

	static final String VERSIONS = "meal_versions";

	private final ReactiveMongoTemplate mongo;

	public MongoMealStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Meal> save(Meal meal) {
		Mono<Meal> stored = meal.version() == 1 ? create(meal) : replace(meal);
		return stored.flatMap(latest -> remember(latest).thenReturn(latest));
	}

	@Override
	public Mono<Void> completeHistory(Meal latest) {
		return remember(latest).then();
	}

	private Mono<Meal> create(Meal meal) {
		return this.mongo.insert(meal, MEALS)
			.onErrorResume(DuplicateKeyException.class,
					taken -> findById(meal.id()).flatMap(this::remember).then(Mono.empty()));
	}

	private Mono<Meal> replace(Meal meal) {
		int before = meal.version() - 1;
		Query unchanged = Query.query(Criteria.where("_id").is(meal.id()).and("version").is(before));
		return findById(meal.id()).filter(current -> current.version() == before)
			.flatMap(current -> remember(current)
				.then(Mono.defer(() -> this.mongo.replace(unchanged, meal, ReplaceOptions.none(), MEALS))))
			.filter(result -> result.getMatchedCount() == 1)
			.map(result -> meal);
	}

	private Mono<MealVersion> remember(Meal meal) {
		return this.mongo.save(meal.snapshot(), VERSIONS);
	}

	@Override
	public Mono<Meal> findById(String id) {
		return this.mongo.findById(id, Meal.class, MEALS);
	}

	@Override
	public Flux<Meal> findLive(Instant from, Instant to) {
		return this.mongo.find(counting().addCriteria(Criteria.where("eatenAt").gte(from).lt(to))
			.with(Sort.by("eatenAt")), Meal.class, MEALS);
	}

	@Override
	public Flux<Meal> findAllLive() {
		return this.mongo.find(counting().with(Sort.by("eatenAt")), Meal.class, MEALS);
	}

	@Override
	public Flux<MealVersion> versions(String mealId) {
		return this.mongo.find(Query.query(Criteria.where("mealId").is(mealId)).with(Sort.by("version")),
				MealVersion.class, VERSIONS);
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.meals;
	}

	@Override
	public Mono<Live> live() {
		return this.mongo.count(counting(), MEALS).map(Live::ofMeals);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind(MEALS, MEALS, List.of("changedAt", "createdAt"),
				this.mongo.findAll(Meal.class, MEALS), erase(MEALS)),
				new Kind("mealVersions", VERSIONS, List.of("savedAt"),
						this.mongo.findAll(MealVersion.class, VERSIONS), erase(VERSIONS)));
	}

	private Mono<Long> erase(String collection) {
		return this.mongo.remove(new Query(), collection).map(DeleteResult::getDeletedCount);
	}

	private static Query counting() {
		return Query.query(Criteria.where("deleted").is(false).and("proposalId").ne(null));
	}

}
