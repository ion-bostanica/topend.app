package app.topend.api.goals.application.port.out;

import java.util.List;

import reactor.core.publisher.Mono;

/** The kinds of training the watch has recorded so far. */
public interface KindsSeen {

	Mono<List<String>> kinds();

}
