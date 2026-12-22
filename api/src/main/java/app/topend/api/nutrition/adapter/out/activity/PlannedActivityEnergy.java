package app.topend.api.nutrition.adapter.out.activity;

import java.time.LocalDate;

import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * The only activity source until step 4: the planned activity energy of the weekday's day
 * type. An adapter that reads recorded activities replaces it (R87, decision 26).
 */
@Component
public class PlannedActivityEnergy implements ActivityEnergyPort {

	@Override
	public Mono<DayTarget.ActivityEnergy> energyOn(LocalDate date, DayType dayType, TargetSettings settings) {
		return Mono.just(new DayTarget.ActivityEnergy(settings.factorsFor(dayType).plannedActivityKcal(),
				DayTarget.ActivityEnergy.Source.planned));
	}

}
