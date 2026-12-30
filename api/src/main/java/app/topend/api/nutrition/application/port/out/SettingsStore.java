package app.topend.api.nutrition.application.port.out;

import app.topend.api.nutrition.domain.targets.TargetSettings;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface SettingsStore {

	/** Appends a settings version; earlier versions are never changed (R6, R80). */
	Mono<TargetSettings> save(TargetSettings settings);

	/** The latest version saved, empty while every factor holds its default. */
	Mono<TargetSettings> latest();

	/** Every version, oldest first. */
	Flux<TargetSettings> history();

}
