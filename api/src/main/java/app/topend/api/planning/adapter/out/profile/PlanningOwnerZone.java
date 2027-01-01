package app.topend.api.planning.adapter.out.profile;

import java.time.ZoneId;

import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.planning.application.port.out.OwnerZone;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The time zone of the profile, which nutrition owns. */
@Component
public class PlanningOwnerZone implements OwnerZone {

	private final TargetsUseCase targets;

	public PlanningOwnerZone(TargetsUseCase targets) {
		this.targets = targets;
	}

	@Override
	public Mono<ZoneId> zone() {
		return this.targets.profile().map(Profile::zoneId);
	}

}
