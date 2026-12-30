package app.topend.api.goals.application.port.out;

import app.topend.api.goals.domain.ListOrder;
import reactor.core.publisher.Mono;

/** The order of each list; a new one takes the place of the one before. */
public interface OrderStore {

	Mono<ListOrder> find(String list);

	Mono<Void> save(ListOrder order);

}
