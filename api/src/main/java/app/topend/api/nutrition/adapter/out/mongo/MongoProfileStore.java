package app.topend.api.nutrition.adapter.out.mongo;

import java.util.List;

import app.topend.api.nutrition.application.NutritionDataService;
import app.topend.api.nutrition.application.port.in.NutritionDataUseCase;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.domain.targets.Profile;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code profile_versions} is append-only: every profile save is kept (R6). */
@Component
public class MongoProfileStore implements ProfileStore, NutritionDataService.Records {

	static final String VERSIONS = "profile_versions";

	private final ReactiveMongoTemplate mongo;

	public MongoProfileStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Profile> save(Profile profile) {
		return this.mongo.insert(profile, VERSIONS);
	}

	@Override
	public Mono<Profile> latest() {
		return this.mongo.findOne(new Query().with(Sort.by(Sort.Direction.DESC, "savedAt")).limit(1), Profile.class,
				VERSIONS);
	}

	@Override
	public Flux<Profile> history() {
		return this.mongo.find(new Query().with(Sort.by("savedAt")), Profile.class, VERSIONS);
	}

	@Override
	public NutritionDataUseCase.Part part() {
		return NutritionDataUseCase.Part.targets;
	}

	@Override
	public List<NutritionDataService.Kind> kinds() {
		return List.of(new NutritionDataService.Kind("profile", history(),
				this.mongo.remove(new Query(), VERSIONS).map(DeleteResult::getDeletedCount)));
	}

}
