package app.topend.api.goals.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.domain.ListOrder;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code goal_orders}: one document per list, the only ones of {@code goals} that are replaced (R136). */
@Component
public class MongoOrderStore implements OrderStore, Records {

	static final String ORDERS = "goal_orders";

	private final ReactiveMongoTemplate mongo;

	public MongoOrderStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<ListOrder> find(String list) {
		return this.mongo.findById(list, ListOrder.class, ORDERS);
	}

	@Override
	public Mono<Void> save(ListOrder order) {
		return this.mongo.save(order, ORDERS).then();
	}

	@Override
	public Part part() {
		return Part.goals;
	}

	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("goalOrders", ORDERS, List.of("savedAt"), this.mongo.findAll(ListOrder.class, ORDERS),
				this.mongo.remove(new Query(), ORDERS).map(DeleteResult::getDeletedCount)));
	}

}
