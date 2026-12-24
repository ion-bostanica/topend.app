package app.topend.api.care;

import java.util.Comparator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import app.topend.api.care.application.port.out.PlanStore;
import app.topend.api.care.domain.PlanVersion;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps records as MongoPlanStore does: by id, never replaced, read in the order they were saved. */
class InMemoryPlanStore implements PlanStore {

	final Map<String, PlanVersion> records = new ConcurrentHashMap<>();

	@Override
	public Mono<Boolean> add(PlanVersion version) {
		return Mono.fromSupplier(() -> this.records.putIfAbsent(version.id(), version) == null);
	}

	@Override
	public Mono<PlanVersion> find(String versionId) {
		return Mono.fromSupplier(() -> this.records.get(versionId));
	}

	@Override
	public Flux<PlanVersion> ofPlan(String planId) {
		return all().filter(version -> version.planId().equals(planId));
	}

	@Override
	public Flux<PlanVersion> all() {
		return Flux.defer(() -> Flux.fromStream(this.records.values()
			.stream()
			.sorted(Comparator.comparing(PlanVersion::savedAt).thenComparing(PlanVersion::id))));
	}

}
