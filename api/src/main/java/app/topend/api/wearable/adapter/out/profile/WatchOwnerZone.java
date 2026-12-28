package app.topend.api.wearable.adapter.out.profile;

import java.time.ZoneId;

import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.wearable.application.port.out.OwnerZone;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The time zone of the profile, the one value the watch's module reads from nutrition. */
@Component
public class WatchOwnerZone implements OwnerZone {

	private final TargetsUseCase targets;

	public WatchOwnerZone(TargetsUseCase targets) {
		this.targets = targets;
	}

	@Override
	public Mono<ZoneId> zone() {
		return this.targets.profile().map(Profile::zoneId);
	}

}
