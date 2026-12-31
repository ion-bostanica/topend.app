package app.topend.api.dependency.adapter.out.profile;

import java.time.ZoneId;

import app.topend.api.dependency.application.port.out.OwnerZone;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.Profile;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The time zone of the profile, all that this module reads of another feature (ADR 0024). */
@Component
public class DependencyOwnerZone implements OwnerZone {

	private final TargetsUseCase targets;

	public DependencyOwnerZone(TargetsUseCase targets) {
		this.targets = targets;
	}

	@Override
	public Mono<ZoneId> zone() {
		return this.targets.profile().map(Profile::zoneId);
	}

}
