package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;

import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import reactor.core.publisher.Mono;

/**
 * The day's activity energy (decision 26): a recorded activity when one exists, else the day
 * type's planned estimate (R87). Garmin joins as an adapter in step 4.
 */
public interface ActivityEnergyPort {

	Mono<DayTarget.ActivityEnergy> energyOn(LocalDate date, DayType dayType, TargetSettings settings);

}
