package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.targets.Profile;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface ProfileStore {

	/** Appends a profile version; the latest saved is the profile. */
	Mono<Profile> save(Profile profile);

	/** The latest version, empty before onboarding (R84). */
	Mono<Profile> latest();

	/** Every version, oldest first. */
	Flux<Profile> history();

}
