package app.topend.api.planning.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.planning.application.port.out.RuleStore;
import app.topend.api.planning.domain.RuleVersion;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code plan_rules}: every version and removal of a rule (R172). */
@Component
public class MongoPlanRuleStore implements RuleStore, Records {

	static final String RULES = "plan_rules";

	private final ReactiveMongoTemplate mongo;

	public MongoPlanRuleStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Void> add(RuleVersion version) {
		return this.mongo.insert(version, RULES).then();
	}

	@Override
	public Flux<RuleVersion> all() {
		return this.mongo.find(new Query().with(Sort.by("savedAt", "_id")), RuleVersion.class, RULES);
	}

	@Override
	public Part part() {
		return Part.plans;
	}

	@Override
	public Mono<Live> live() {
		return all().collectList().map(saved -> Live.ofRulesAndPlans(RuleVersion.present(saved, List.of()).size()));
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("planRules", RULES, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), RULES).map(DeleteResult::getDeletedCount)));
	}

}
