package app.topend.api.nutrition.adapter.out.mongo;

import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.domain.MealProposal;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
public class MongoProposalStore implements ProposalStore {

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

}
