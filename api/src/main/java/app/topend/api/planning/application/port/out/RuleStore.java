package app.topend.api.planning.application.port.out;

import app.topend.api.planning.domain.RuleVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every version of every rule, only ever added. */
public interface RuleStore {

	Mono<Void> add(RuleVersion version);

	/** In the order they were saved. */
	Flux<RuleVersion> all();

}
