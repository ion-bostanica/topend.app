package app.topend.api.nutrition.application;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.application.port.out.BodyWeightPort;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetEngine;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/**
 * Profile and settings are saved as versions and never changed (R6, R80); a date's targets
 * are computed on read from the settings version in effect on it (R26) and the day type of a
 * confirmed plan (R181).
 */
@Service
public class TargetsService implements TargetsUseCase {

	private final ProfileStore profiles;

	private final SettingsStore settings;

	private final BodyWeightPort weights;

	private final ActivityEnergyPort activities;

	private final PlannedDayTypePort plans;

	private final Clock clock;

	@Autowired
	public TargetsService(ProfileStore profiles, SettingsStore settings, BodyWeightPort weights,
			ActivityEnergyPort activities, PlannedDayTypePort plans) {
		this(profiles, settings, weights, activities, plans, Clock.systemUTC());
	}

	public TargetsService(ProfileStore profiles, SettingsStore settings, BodyWeightPort weights,
			ActivityEnergyPort activities, PlannedDayTypePort plans, Clock clock) {
		this.profiles = profiles;
		this.settings = settings;
		this.weights = weights;
		this.activities = activities;
		this.plans = plans;
		this.clock = clock;
	}

	@Override
	public Mono<Profile> profile() {
		return this.profiles.latest();
	}

	@Override
	public Mono<Profile> saveProfile(ProfileInput input, String author) {
		ZoneId zone = validZone(input.zone());
		LocalDate today = LocalDate.now(this.clock.withZone(zone));
		if (input.heightCm() == null || input.heightCm() < 100 || input.heightCm() > 250) {
			throw new Invalid("heightCm must be 100 to 250");
		}
		if (input.weightKg() == null || input.weightKg() < 30 || input.weightKg() > 300) {
			throw new Invalid("weightKg must be 30 to 300");
		}
		if (input.sex() == null) {
			throw new Invalid("sex is required");
		}
		if (input.birthDate() == null || input.birthDate().isAfter(today.minusYears(10))) {
			throw new Invalid("birthDate must be at least 10 years ago");
		}
		LocalDate weightDate = input.weightDate() != null ? input.weightDate() : today;
		if (weightDate.isAfter(today)) {
			throw new Invalid("weightDate must not be in the future");
		}
		return this.profiles.save(new Profile(UUID.randomUUID().toString(), input.heightCm(), input.birthDate(),
				input.sex(), input.weightKg(), weightDate, zone.getId(), author, this.clock.instant()));
	}

	@Override
	public Mono<Settings> settings() {
		return this.settings.latest().defaultIfEmpty(TargetSettings.DEFAULTS).map(TargetsService::view);
	}

	@Override
	public Mono<Settings> saveSettings(TargetSettings.Change change, String author) {
		Instant now = this.clock.instant();
		return this.profiles.latest()
			.map(Profile::zoneId)
			.defaultIfEmpty(ZoneOffset.UTC)
			.zipWith(this.settings.latest().defaultIfEmpty(TargetSettings.DEFAULTS))
			.flatMap(zoneAndCurrent -> {
				LocalDate today = LocalDate.ofInstant(now, zoneAndCurrent.getT1());
				TargetSettings next;
				try {
					next = zoneAndCurrent.getT2().apply(change, UUID.randomUUID().toString(), today, author, now);
				}
				catch (IllegalArgumentException invalid) {
					return Mono.error(new Invalid(invalid.getMessage()));
				}
				return this.settings.save(next);
			})
			.map(TargetsService::view);
	}

	@Override
	public Mono<List<TargetSettings>> settingsHistory() {
		return this.settings.history().collectList();
	}

	@Override
	public Mono<List<DayTarget>> targets(LocalDate from, LocalDate to) {
		return this.profiles.latest()
			.switchIfEmpty(Mono.error(NoProfile::new))
			.flatMap(profile -> Mono
				.zip(this.settings.history().collectList(), this.weights.weightsBetween(from, to),
						this.activities.recordedBetween(from, to), this.plans.plannedBetween(from, to))
				.map(read -> {
					DayTarget.BodyWeight typed = new DayTarget.BodyWeight(profile.weightKg(), profile.weightDate());
					return from.datesUntil(to.plusDays(1))
						.map(date -> TargetEngine.target(date, profile,
								TargetSettings.inEffectOn(date, read.getT1()),
								read.getT2().getOrDefault(date, typed),
								read.getT3().getOrDefault(date, DayTarget.Recorded.NOTHING),
								Optional.ofNullable(read.getT4().get(date))))
						.toList();
				}));
	}

	private static Settings view(TargetSettings current) {
		return new Settings(current, current.defaults());
	}

	private static ZoneId validZone(String zone) {
		if (zone == null || zone.isBlank()) {
			throw new Invalid("zone is required");
		}
		try {
			return ZoneId.of(zone.strip());
		}
		catch (DateTimeException unknown) {
			throw new Invalid("unknown zone " + zone);
		}
	}

}
