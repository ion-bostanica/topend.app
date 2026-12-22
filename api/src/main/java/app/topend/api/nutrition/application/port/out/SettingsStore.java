package app.topend.api.nutrition.application.port.out;

import java.time.LocalDate;

import app.topend.api.nutrition.domain.targets.TargetSettings;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

public interface SettingsStore {

	/** Appends a settings version; earlier versions are never changed (R6, R80). */
	Mono<TargetSettings> save(TargetSettings settings);

	/** The latest version saved, empty while every factor holds its default. */
	Mono<TargetSettings> latest();

	/** The version in effect on {@code date}: the last saved with {@code effectiveFrom} on or before it. */
	Mono<TargetSettings> inEffectOn(LocalDate date);

	/** Every version, oldest first. */
	Flux<TargetSettings> history();

}
