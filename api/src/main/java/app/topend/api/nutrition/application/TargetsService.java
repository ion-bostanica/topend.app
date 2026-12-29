package app.topend.api.nutrition.application;

import java.time.Clock;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.application.port.out.BodyWeightPort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetEngine;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Profile and settings are saved as versions and never changed (R6, R80); a date's targets
 * are computed on read from the settings version in effect on it (R26).
 */
@Service
public class TargetsService implements TargetsUseCase {

	private final ProfileStore profiles;

	private final SettingsStore settings;

	private final BodyWeightPort weights;

	private final ActivityEnergyPort activities;

	private final Clock clock;

	@Autowired
	public TargetsService(ProfileStore profiles, SettingsStore settings, BodyWeightPort weights,
			ActivityEnergyPort activities) {
		this(profiles, settings, weights, activities, Clock.systemUTC());
	}

	public TargetsService(ProfileStore profiles, SettingsStore settings, BodyWeightPort weights,
			ActivityEnergyPort activities, Clock clock) {
		this.profiles = profiles;
		this.settings = settings;
		this.weights = weights;
		this.activities = activities;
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
			.flatMap(profile -> this.activities.recordedBetween(from, to)
				.flatMap(recorded -> Flux.fromStream(from.datesUntil(to.plusDays(1)))
					.concatMap(
							date -> target(date, profile, recorded.getOrDefault(date, DayTarget.Recorded.NOTHING)))
					.collectList()));
	}

	private Mono<DayTarget> target(LocalDate date, Profile profile, DayTarget.Recorded recorded) {
		return this.settings.inEffectOn(date)
			.defaultIfEmpty(TargetSettings.DEFAULTS)
			.flatMap(inEffect -> this.weights.weightOn(date)
				.defaultIfEmpty(new DayTarget.BodyWeight(profile.weightKg(), profile.weightDate()))
				.map(weight -> TargetEngine.target(date, profile, inEffect, weight, recorded)));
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
