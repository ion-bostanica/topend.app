package app.topend.api.care.adapter.out.profile;

import java.time.ZoneId;

import app.topend.api.care.application.port.out.OwnerZone;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.Profile;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The time zone of the profile, the one value care reads from nutrition (ADR 0018). */
@Component
public class ProfileOwnerZone implements OwnerZone {

	private final TargetsUseCase targets;

	public ProfileOwnerZone(TargetsUseCase targets) {
		this.targets = targets;
	}

	@Override
	public Mono<ZoneId> zone() {
		return this.targets.profile().map(Profile::zoneId);
	}

}
