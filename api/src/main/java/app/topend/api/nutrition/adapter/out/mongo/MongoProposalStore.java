package app.topend.api.nutrition.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.domain.MealProposal;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
public class MongoProposalStore implements ProposalStore, Records {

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
	public DataUseCase.Part part() {
		return DataUseCase.Part.meals;
	}

	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind(COLLECTION, COLLECTION, List.of("createdAt"),
				this.mongo.findAll(MealProposal.class, COLLECTION),
				this.mongo.remove(new Query(), COLLECTION).map(DeleteResult::getDeletedCount)));
	}

}
