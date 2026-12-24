package app.topend.api.care.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.function.BiFunction;
import java.util.regex.Pattern;

import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.application.port.out.OwnerZone;
import app.topend.api.care.application.port.out.PlanStore;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.PlanVersion.Action;
import app.topend.api.care.domain.PlanVersion.Stamp;
import app.topend.api.care.domain.Refused;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; what counts is worked out on read by {@link Plan#of}. */
@Service
public class PlansService implements PlansUseCase {

	private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

	private final PlanStore store;

	private final OwnerZone owner;

	private final Clock clock;

	@Autowired
	public PlansService(PlanStore store, OwnerZone owner) {
		this(store, owner, Clock.systemUTC());
	}

	public PlansService(PlanStore store, OwnerZone owner, Clock clock) {
		this.store = store;
		this.owner = owner;
		this.clock = clock;
	}

	@Override
	public Mono<Plans> plans() {
		return zone().flatMap(zone -> this.store.all()
			.collectList()
			.map(saved -> new Plans(today(zone), zone.getId(), Plan.all(saved))));
	}

	@Override
	public Mono<Saved> create(String planId, String versionId, PlanDraft draft, String author) {
		return save(planId, versionId, Action.version, author, (saved, stamp) -> {
			if (!saved.isEmpty()) {
				throw new Refused("id");
			}
			return Plan.first(checked(draft).version(stamp));
		});
	}

	@Override
	public Mono<Saved> change(String planId, String versionId, PlanDraft draft, String author) {
		return save(planId, versionId, Action.version, author,
				(saved, stamp) -> live(saved).change(checked(draft).version(stamp)));
	}

	@Override
	public Mono<Saved> stop(String planId, String versionId, LocalDate lastDay, String author) {
		return save(planId, versionId, Action.stop, author, (saved, stamp) -> live(saved).stop(lastDay, stamp));
	}

	@Override
	public Mono<Void> remove(String planId, String versionId, String author) {
		return save(planId, versionId, Action.removal, author, (saved, stamp) -> live(saved).removal(stamp))
			.onErrorResume(Refused.class,
					refused -> refused.code().equals(Refused.GONE) ? Mono.empty() : Mono.error(refused))
			.then();
	}

	private Mono<Saved> save(String planId, String versionId, Action action, String author,
			BiFunction<List<PlanVersion>, Stamp, PlanVersion> next) {
		return zone().flatMap(zone -> {
			checkId(planId, "id");
			checkId(versionId, "versionId");
			Mono<Saved> repeated = this.store.find(versionId).map(there -> {
				if (!there.planId().equals(planId) || there.action() != action) {
					throw new Refused("versionId");
				}
				return new Saved(planId, versionId, true);
			});
			return repeated.switchIfEmpty(Mono.defer(() -> this.store.ofPlan(planId)
				.collectList()
				.map(saved -> next.apply(saved, stamp(planId, versionId, zone, author, saved)))
				.flatMap(this.store::add)
				.flatMap(added -> added ? Mono.just(new Saved(planId, versionId, false)) : repeated)));
		});
	}

	/** The saved time orders a plan's records, so it is always after the ones that were read. */
	private Stamp stamp(String planId, String versionId, ZoneId zone, String author, List<PlanVersion> saved) {
		Instant now = this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
		Instant savedAt = saved.isEmpty() || now.isAfter(saved.getLast().savedAt()) ? now
				: saved.getLast().savedAt().plusMillis(1);
		return new Stamp(versionId, planId, LocalDate.ofInstant(now, zone), author, savedAt);
	}

	private static Plan live(List<PlanVersion> saved) {
		return Plan.of(saved).orElseThrow(() -> new Refused(Refused.GONE));
	}

	private static PlanDraft checked(PlanDraft draft) {
		if (draft == null) {
			throw new Refused("version");
		}
		return draft;
	}

	private static void checkId(String id, String code) {
		if (id == null || !ID.matcher(id).matches()) {
			throw new Refused(code);
		}
	}

	private Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(NoZone::new));
	}

	private LocalDate today(ZoneId zone) {
		return LocalDate.now(this.clock.withZone(zone));
	}

}
