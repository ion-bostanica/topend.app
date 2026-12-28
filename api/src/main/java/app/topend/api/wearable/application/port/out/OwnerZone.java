package app.topend.api.wearable.application.port.out;

import java.time.ZoneId;

import reactor.core.publisher.Mono;

public interface OwnerZone {

	/** The owner's time zone; empty while there is no profile. */
	Mono<ZoneId> zone();

}
