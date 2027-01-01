package app.topend.api.planning.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.planning.application.port.out.RuleOrderStore;
import app.topend.api.planning.domain.RuleOrder;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** {@code plan_rule_order}: one document, replaced with each new order. */
@Component
public class MongoPlanRuleOrderStore implements RuleOrderStore, Records {

	static final String ORDER = "plan_rule_order";

	private final ReactiveMongoTemplate mongo;

	public MongoPlanRuleOrderStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<RuleOrder> find() {
		return this.mongo.findById(RuleOrder.RULES, RuleOrder.class, ORDER);
	}

	@Override
	public Mono<Void> save(RuleOrder order) {
		return this.mongo.save(order, ORDER).then();
	}

	@Override
	public Part part() {
		return Part.plans;
	}

	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("planRuleOrder", ORDER, List.of("savedAt"), this.mongo.findAll(RuleOrder.class, ORDER),
				this.mongo.remove(new Query(), ORDER).map(DeleteResult::getDeletedCount)));
	}

}
