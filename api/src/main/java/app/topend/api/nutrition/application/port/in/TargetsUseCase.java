package app.topend.api.nutrition.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import reactor.core.publisher.Mono;

/** Profile, target settings with history, and each date's targets computed on read. */
public interface TargetsUseCase {

	Mono<Profile> profile();

	Mono<Profile> saveProfile(ProfileInput input, String author);

	Mono<Settings> settings();

	Mono<Settings> saveSettings(TargetSettings.Change change, String author);

	Mono<List<TargetSettings>> settingsHistory();

	Mono<List<DayTarget>> targets(LocalDate from, LocalDate to);

	/** The onboarding answers (R84); a null {@code weightDate} is today in the profile's zone. */
	record ProfileInput(Double heightCm, LocalDate birthDate, Profile.Sex sex, Double weightKg, LocalDate weightDate,
			String zone) {
	}

	/** The settings in effect now and the factors that still hold their defaults. */
	record Settings(TargetSettings current, List<String> defaults) {
	}

	/** No profile yet: the app asks for one before showing targets (R84). */
	class NoProfile extends RuntimeException {

		public NoProfile() {
			super("no profile yet");
		}

	}

	class Invalid extends RuntimeException {

		public Invalid(String message) {
			super(message);
		}

	}

}
