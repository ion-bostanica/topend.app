package app.topend.api.planning.application.port.out;

import java.time.ZoneId;

import reactor.core.publisher.Mono;

/** The time zone the owner's days are counted in; empty while there is no profile. */
public interface OwnerZone {

	Mono<ZoneId> zone();

}
