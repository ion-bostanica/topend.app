package app.topend.api.nutrition;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

class InMemorySettingsStore implements SettingsStore {

	final List<TargetSettings> versions = new CopyOnWriteArrayList<>();

	@Override
	public Mono<TargetSettings> save(TargetSettings settings) {
		return Mono.fromSupplier(() -> {
			this.versions.add(settings);
			return settings;
		});
	}

	@Override
	public Mono<TargetSettings> latest() {
		return history().takeLast(1).next();
	}

	@Override
	public Flux<TargetSettings> history() {
		return Flux.defer(() -> Flux.fromIterable(this.versions));
	}

}
