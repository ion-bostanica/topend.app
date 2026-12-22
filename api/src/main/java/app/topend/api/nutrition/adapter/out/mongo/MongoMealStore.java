package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.util.List;

import app.topend.api.nutrition.application.NutritionDataService;
import app.topend.api.nutrition.application.port.in.NutritionDataUseCase;
import app.topend.api.nutrition.application.port.out.MealStore;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealVersion;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * {@code meals} holds each meal's latest version; {@code meal_versions} is append-only and
 * keeps every version, deleted ones included (R85).
 */
@Component
public class MongoMealStore implements MealStore, NutritionDataService.Records {

	static final String MEALS = "meals";

	static final String VERSIONS = "meal_versions";

	private final ReactiveMongoTemplate mongo;

	public MongoMealStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Meal> save(Meal meal) {
		return this.mongo.insert(meal.snapshot(), VERSIONS).then(this.mongo.save(meal, MEALS));
	}

	@Override
	public Mono<Meal> findById(String id) {
		return this.mongo.findById(id, Meal.class, MEALS);
	}

	@Override
	public Flux<Meal> findLive(Instant from, Instant to) {
		return this.mongo.find(live().addCriteria(Criteria.where("eatenAt").gte(from).lt(to))
			.with(Sort.by("eatenAt")), Meal.class, MEALS);
	}

	@Override
	public Flux<Meal> findAllLive() {
		return this.mongo.find(live().with(Sort.by("eatenAt")), Meal.class, MEALS);
	}

	@Override
	public Flux<MealVersion> versions(String mealId) {
		return this.mongo.find(Query.query(Criteria.where("mealId").is(mealId)).with(Sort.by("version")),
				MealVersion.class, VERSIONS);
	}

	@Override
	public NutritionDataUseCase.Part part() {
		return NutritionDataUseCase.Part.meals;
	}

	@Override
	public List<NutritionDataService.Kind> kinds() {
		return List.of(new NutritionDataService.Kind(MEALS, this.mongo.findAll(Meal.class, MEALS), erase(MEALS)),
				new NutritionDataService.Kind("mealVersions", this.mongo.findAll(MealVersion.class, VERSIONS),
						erase(VERSIONS)));
	}

	private Mono<Long> erase(String collection) {
		return this.mongo.remove(new Query(), collection).map(DeleteResult::getDeletedCount);
	}

	private static Query live() {
		return Query.query(Criteria.where("deleted").is(false).and("proposalId").ne(null));
	}

}
