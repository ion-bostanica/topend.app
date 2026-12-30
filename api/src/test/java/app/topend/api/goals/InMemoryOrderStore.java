package app.topend.api.goals;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.domain.ListOrder;
import reactor.core.publisher.Mono;

class InMemoryOrderStore implements OrderStore {

	final Map<String, ListOrder> orders = new ConcurrentHashMap<>();

	@Override
	public Mono<ListOrder> find(String list) {
		return Mono.fromSupplier(() -> this.orders.get(list));
	}

	@Override
	public Mono<Void> save(ListOrder order) {
		return Mono.fromRunnable(() -> this.orders.put(order.id(), order));
	}

}
