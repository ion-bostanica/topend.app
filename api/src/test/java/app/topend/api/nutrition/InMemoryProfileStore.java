package app.topend.api.nutrition;

import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.domain.targets.Profile;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

class InMemoryProfileStore implements ProfileStore {

	final List<Profile> versions = new CopyOnWriteArrayList<>();

	@Override
	public Mono<Profile> save(Profile profile) {
		return Mono.fromSupplier(() -> {
			this.versions.add(profile);
			return profile;
		});
	}

	@Override
	public Mono<Profile> latest() {
		return history().takeLast(1).next();
	}

	@Override
	public Flux<Profile> history() {
		return Flux.defer(() -> Flux.fromIterable(this.versions));
	}

}
