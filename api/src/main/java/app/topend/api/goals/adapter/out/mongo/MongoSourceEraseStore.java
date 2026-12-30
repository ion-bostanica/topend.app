package app.topend.api.goals.adapter.out.mongo;

import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.goals.application.port.out.SourceEraseStore;
import app.topend.api.goals.domain.SourceErase;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code goal_source_erases}: that the owner erased a source of goals and habits, and never what it held (R142). */
@Component
public class MongoSourceEraseStore implements SourceEraseStore, Records {

	static final String ERASES = "goal_source_erases";

	private final ReactiveMongoTemplate mongo;

	public MongoSourceEraseStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Flux<SourceErase> all() {
		return this.mongo.find(new Query().with(Sort.by("savedAt", "_id")), SourceErase.class, ERASES);
	}

	@Override
	public Mono<Void> save(SourceErase note) {
		return this.mongo.save(note, ERASES).then();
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
		return List.of(new Kind("goalSourceErases", ERASES, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), ERASES).map(DeleteResult::getDeletedCount)));
	}

}
