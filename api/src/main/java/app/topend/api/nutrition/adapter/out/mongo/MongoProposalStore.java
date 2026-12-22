package app.topend.api.nutrition.adapter.out.mongo;

import java.util.List;

import app.topend.api.nutrition.application.NutritionDataService;
import app.topend.api.nutrition.application.port.in.NutritionDataUseCase;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.domain.MealProposal;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
public class MongoProposalStore implements ProposalStore, NutritionDataService.Records {

	static final String COLLECTION = "proposals";

	private final ReactiveMongoTemplate mongo;

	public MongoProposalStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<MealProposal> save(MealProposal proposal) {
		return this.mongo.save(proposal, COLLECTION);
	}

	@Override
	public Mono<MealProposal> findById(String id) {
		return this.mongo.findById(id, MealProposal.class, COLLECTION);
	}

	@Override
	public NutritionDataUseCase.Part part() {
		return NutritionDataUseCase.Part.meals;
	}

	@Override
	public List<NutritionDataService.Kind> kinds() {
		return List.of(new NutritionDataService.Kind(COLLECTION, this.mongo.findAll(MealProposal.class, COLLECTION),
				this.mongo.remove(new Query(), COLLECTION).map(DeleteResult::getDeletedCount)));
	}

}
