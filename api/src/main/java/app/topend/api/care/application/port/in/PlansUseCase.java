package app.topend.api.care.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanDraft;
import reactor.core.publisher.Mono;

/**
 * Plans and routines, saved, changed from a day, stopped and removed (R30 to R32, R90 to R92). The
 * ids come from the device, so a call repeated with the same {@code versionId} saves nothing new.
 */
public interface PlansUseCase {

	Mono<Plans> plans();

	/** Every plan there ever was, removed ones too, as of the owner's today. */
	Mono<List<KnownPlan>> known();

	Mono<Saved> create(String planId, String versionId, PlanDraft draft, String author);

	Mono<Saved> change(String planId, String versionId, PlanDraft draft, String author);

	Mono<Saved> stop(String planId, String versionId, LocalDate lastDay, String author);

	/** Completes also when the plan is unknown or was removed before. */
	Mono<Void> remove(String planId, String versionId, String author);

	/** Every plan that was not removed, ended ones too, as of the owner's {@code today}. */
	record Plans(LocalDate today, String zone, List<Plan> plans) {
	}

	/** @param repeated the record was there already */
	record Saved(String planId, String versionId, boolean repeated) {
	}

	/** Without a profile there is no time zone, so no "today". */
	class NoZone extends RuntimeException {

		public NoZone() {
			super("no time zone yet");
		}

	}

}
