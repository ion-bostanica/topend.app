package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.MealProposal;
import reactor.core.publisher.Mono;

public interface ProposalStore {

	Mono<MealProposal> save(MealProposal proposal);

	Mono<MealProposal> findById(String id);

}
