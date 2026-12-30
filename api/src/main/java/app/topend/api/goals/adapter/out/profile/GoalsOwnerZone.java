package app.topend.api.goals.adapter.out.profile;

import java.time.ZoneId;

import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.Profile;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The time zone of the profile, which nutrition owns (ADR 0024). */
@Component
public class GoalsOwnerZone implements OwnerZone {

	private final TargetsUseCase targets;

	public GoalsOwnerZone(TargetsUseCase targets) {
		this.targets = targets;
	}

	@Override
	public Mono<ZoneId> zone() {
		return this.targets.profile().map(Profile::zoneId);
	}

}
