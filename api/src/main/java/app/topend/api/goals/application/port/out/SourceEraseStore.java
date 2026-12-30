package app.topend.api.goals.application.port.out;

import app.topend.api.goals.domain.SourceErase;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The notes about erased sources, one record per erase. */
public interface SourceEraseStore {

	Flux<SourceErase> all();

	/** Adds the note, or replaces it by its id. */
	Mono<Void> save(SourceErase note);

}
