package app.topend.api.planning.application.port.out;

import app.topend.api.planning.domain.RuleOrder;
import reactor.core.publisher.Mono;

/** The order of the rules; a new one takes the place of the one before. */
public interface RuleOrderStore {

	Mono<RuleOrder> find();

	Mono<Void> save(RuleOrder order);

}
