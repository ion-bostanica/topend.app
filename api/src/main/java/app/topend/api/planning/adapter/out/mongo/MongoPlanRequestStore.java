package app.topend.api.planning.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.planning.application.port.out.RequestStore;
import app.topend.api.planning.domain.PlanRequest;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code plan_requests}: each plan the owner asked for, saved again when it ends. */
@Component
public class MongoPlanRequestStore implements RequestStore, Records {

	static final String REQUESTS = "plan_requests";

	private final ReactiveMongoTemplate mongo;

	public MongoPlanRequestStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Void> save(PlanRequest request) {
		return this.mongo.save(request, REQUESTS).then();
	}

	@Override
	public Flux<PlanRequest> all() {
		return this.mongo.find(new Query().with(Sort.by("askedAt", "_id")), PlanRequest.class, REQUESTS);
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
		return List.of(new Kind("planRequests", REQUESTS, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), REQUESTS).map(DeleteResult::getDeletedCount)));
	}

}
