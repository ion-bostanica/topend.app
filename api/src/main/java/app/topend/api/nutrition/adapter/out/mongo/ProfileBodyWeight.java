package app.topend.api.nutrition.adapter.out.mongo;

import java.time.LocalDate;
import java.util.Comparator;

import app.topend.api.nutrition.application.port.out.BodyWeightPort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * The weight the owner typed in the profile: the latest taken on or before the date, else the
 * earliest one, so a date before the first weigh-in still has a target (R80).
 */
@Component
public class ProfileBodyWeight implements BodyWeightPort {

	private final ProfileStore profiles;

	public ProfileBodyWeight(ProfileStore profiles) {
		this.profiles = profiles;
	}

	@Override
	public Mono<DayTarget.BodyWeight> weightOn(LocalDate date) {
		return this.profiles.history()
			.collectList()
			.flatMap(versions -> Mono.justOrEmpty(versions.stream()
				.filter(profile -> !profile.weightDate().isAfter(date))
				.max(Comparator.comparing(Profile::weightDate).thenComparing(Profile::savedAt))
				.or(() -> versions.stream().min(Comparator.comparing(Profile::weightDate)))))
			.map(profile -> new DayTarget.BodyWeight(profile.weightKg(), profile.weightDate()));
	}

}
