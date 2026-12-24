package app.topend.api.care.adapter.out.mongo;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.care.application.port.out.MarkStore;
import app.topend.api.care.domain.Mark;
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

/** {@code care_marks} is append-only: a changed or cleared mark is a document of its own (R94). */
@Component
public class MongoMarkStore implements MarkStore, Records {

	static final String MARKS = "care_marks";

	private final ReactiveMongoTemplate mongo;

	public MongoMarkStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<Boolean> add(Mark mark) {
		return this.mongo.insert(mark, MARKS)
			.thenReturn(true)
			.onErrorResume(DuplicateKeyException.class, taken -> Mono.just(false));
	}

	@Override
	public Mono<Mark> find(String id) {
		return this.mongo.findById(id, Mark.class, MARKS);
	}

	@Override
	public Flux<Mark> between(LocalDate from, LocalDate to) {
		return saved(Query.query(Criteria.where("date").gte(from).lte(to)));
	}

	private Flux<Mark> all() {
		return saved(new Query());
	}

	private Flux<Mark> saved(Query query) {
		return this.mongo.find(query.with(Sort.by("savedAt", "_id")), Mark.class, MARKS);
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.care;
	}

	/** The owner sees these only with their plan, which the plan store names. */
	@Override
	public Mono<Live> live() {
		return Mono.just(Live.NOTHING);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("careMarks", MARKS, List.of("savedAt"), all(),
				this.mongo.remove(new Query(), MARKS).map(DeleteResult::getDeletedCount)));
	}

}
