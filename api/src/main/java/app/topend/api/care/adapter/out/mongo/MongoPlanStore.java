package app.topend.api.care.adapter.out.mongo;

import java.util.List;

import app.topend.api.care.application.port.out.PlanStore;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import com.mongodb.client.result.DeleteResult;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * {@code plan_versions} is append-only: every version, stop and removal is a document of its own,
 * under the id the device gave it (R91, R92).
 */
@Component
public class MongoPlanStore implements PlanStore, Records {

	static final String VERSIONS = "plan_versions";

	private final ReactiveMongoTemplate mongo;

	public MongoPlanStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Boolean> add(PlanVersion version) {
		return this.mongo.insert(version, VERSIONS)
			.thenReturn(true)
			.onErrorResume(DuplicateKeyException.class, taken -> Mono.just(false));
	}

	@Override
	public Mono<PlanVersion> find(String versionId) {
		return this.mongo.findById(versionId, PlanVersion.class, VERSIONS);
	}

	@Override
	public Flux<PlanVersion> ofPlan(String planId) {
		return this.mongo.find(asSaved(Query.query(Criteria.where("planId").is(planId))), PlanVersion.class, VERSIONS);
	}

	@Override
	public Flux<PlanVersion> all() {
		return this.mongo.find(asSaved(new Query()), PlanVersion.class, VERSIONS);
	}

	private static Query asSaved(Query query) {
		return query.with(Sort.by("savedAt", "_id"));
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.care;
	}

	@Override
	public Mono<Live> live() {
		return all().collectList()
			.map(saved -> Live.ofPlans(Plan.all(saved).stream().map(plan -> plan.latest().name()).toList()));
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("planVersions", VERSIONS, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), VERSIONS).map(DeleteResult::getDeletedCount)));
	}

}
