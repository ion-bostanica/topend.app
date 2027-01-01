package app.topend.api.planning.application;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.function.Function;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import app.topend.api.planning.application.port.in.Changed;
import app.topend.api.planning.application.port.in.NoZone;
import app.topend.api.planning.application.port.in.PlanRulesUseCase;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.application.port.in.Saved;
import app.topend.api.planning.application.port.in.Unknown;
import app.topend.api.planning.application.port.out.OwnerZone;
import app.topend.api.planning.application.port.out.RuleOrderStore;
import app.topend.api.planning.application.port.out.RuleStore;
import app.topend.api.planning.domain.RuleForm;
import app.topend.api.planning.domain.RuleOrder;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.RuleVersion.Action;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; the rules as they are now are worked out on read. */
@Service
public class PlanRulesService implements PlanRulesUseCase {

	private final RuleStore versions;

	private final RuleOrderStore orders;

	private final OwnerZone owner;

	private final PlanningGate gate;

	private final Clock clock;

	@Autowired
	public PlanRulesService(RuleStore versions, RuleOrderStore orders, OwnerZone owner, PlanningGate gate) {
		this(versions, orders, owner, gate, Clock.systemUTC());
	}

	public PlanRulesService(RuleStore versions, RuleOrderStore orders, OwnerZone owner, PlanningGate gate,
			Clock clock) {
		this.versions = versions;
		this.orders = orders;
		this.owner = owner;
		this.gate = gate;
		this.clock = clock;
	}

	@Override
	public Mono<List<RuleVersion>> rules() {
		return zone().then(present(this.versions, this.orders));
	}

	static Mono<List<RuleVersion>> present(RuleStore versions, RuleOrderStore orders) {
		return Mono.zip(versions.all().collectList(),
				orders.find().map(RuleOrder::ids).defaultIfEmpty(List.of()), RuleVersion::present);
	}

	private Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(NoZone::new));
	}

	@Override
	public Mono<Saved> create(String ruleId, String versionId, RuleDraft draft, String author) {
		return save(ruleId, versionId, null, Action.version, saved -> {
			if (saved.stream().anyMatch(version -> version.ruleId().equals(ruleId))) {
				throw new Refused("id");
			}
			RuleForm form = form(draft);
			if (form.type().once() && RuleVersion.present(saved, List.of())
				.stream()
				.anyMatch(version -> version.form().type() == form.type())) {
				throw new Refused("type");
			}
			return form;
		}, author);
	}

	@Override
	public Mono<Saved> change(String ruleId, String versionId, String after, RuleDraft draft, String author) {
		return save(ruleId, versionId, after, Action.version, saved -> {
			RuleVersion present = present(saved, ruleId, after);
			RuleForm form = form(draft);
			if (form.type() != present.form().type()) {
				throw new Refused("type");
			}
			return form;
		}, author);
	}

	@Override
	public Mono<Saved> remove(String ruleId, String versionId, String after, String author) {
		return save(ruleId, versionId, after, Action.removal, saved -> {
			present(saved, ruleId, after);
			return null;
		}, author);
	}

	private static RuleForm form(RuleDraft draft) {
		if (draft == null) {
			throw new Refused("rule");
		}
		return draft.form();
	}

	private static RuleVersion present(List<RuleVersion> saved, String ruleId, String after) {
		RuleVersion last = saved.stream()
			.filter(version -> version.ruleId().equals(ruleId))
			.reduce((_, later) -> later)
			.orElseThrow(Unknown::new);
		if (!last.id().equals(after)) {
			throw new Changed(last.savedAt());
		}
		if (last.action() == Action.removal) {
			throw new Unknown();
		}
		return last;
	}

	/** @param next makes the fields from every version saved so far; null for a removal */
	private Mono<Saved> save(String ruleId, String versionId, String after, Action action,
			Function<List<RuleVersion>, RuleForm> next, String author) {
		return zone().then(Mono.defer(() -> {
			DeviceIds.check(ruleId, "id");
			DeviceIds.check(versionId, after, "versionId");
			return this.gate.write(this.versions.all().collectList().flatMap(saved -> {
				Optional<RuleVersion> there = saved.stream()
					.filter(version -> version.id().equals(versionId))
					.findFirst();
				if (there.isPresent()) {
					if (!there.get().ruleId().equals(ruleId) || there.get().action() != action) {
						throw new Refused("versionId");
					}
					return Mono.just(new Saved(ruleId, versionId, true));
				}
				return this.versions
					.add(new RuleVersion(versionId, ruleId, after, action, next.apply(saved), author,
							SavedTimes.after(now(), saved.stream().map(RuleVersion::savedAt))))
					.thenReturn(new Saved(ruleId, versionId, false));
			}));
		}));
	}

	@Override
	public Mono<Void> order(List<String> ids, String author) {
		return zone().then(this.gate.write(this.versions.all().collectList().flatMap(saved -> {
			List<String> present = RuleVersion.present(saved, List.of()).stream().map(RuleVersion::ruleId).toList();
			if (ids == null || new HashSet<>(ids).size() < ids.size() || !ids.containsAll(present)) {
				throw new Refused("ids");
			}
			return this.orders.save(
					new RuleOrder(RuleOrder.RULES, ids.stream().filter(present::contains).toList(), author, now()));
		})));
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

}
