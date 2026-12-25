package app.topend.api.nutrition.adapter.out.mongo;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * {@code target_settings} is append-only: each save is a version in effect from its local
 * date, and every version is kept with its time and author (R6, R80).
 */
@Component
public class MongoSettingsStore implements SettingsStore, Records {

	static final String VERSIONS = "target_settings";

	private final ReactiveMongoTemplate mongo;

	public MongoSettingsStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<TargetSettings> save(TargetSettings settings) {
		return this.mongo.insert(settings, VERSIONS);
	}

	@Override
	public Mono<TargetSettings> latest() {
		return this.mongo.findOne(new Query().with(Sort.by(Sort.Direction.DESC, "savedAt")).limit(1),
				TargetSettings.class, VERSIONS);
	}

	@Override
	public Mono<TargetSettings> inEffectOn(LocalDate date) {
		return history().filter(version -> !version.effectiveFrom().isAfter(date))
			.reduce((earlier, later) -> later);
	}

	@Override
	public Flux<TargetSettings> history() {
		return this.mongo.find(new Query().with(Sort.by("savedAt")), TargetSettings.class, VERSIONS);
	}

	@Override
	public DataUseCase.Part part() {
		return DataUseCase.Part.targets;
	}

	@Override
	public Mono<Live> live() {
		return this.mongo.exists(new Query(), VERSIONS).map(Live::ofBodyData);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("settings", VERSIONS, List.of("savedAt"), history(),
				this.mongo.remove(new Query(), VERSIONS).map(DeleteResult::getDeletedCount)));
	}

}
