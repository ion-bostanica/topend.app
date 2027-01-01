package app.topend.api.planning.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Stream;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import app.topend.api.planning.application.port.in.BreaksRules;
import app.topend.api.planning.application.port.in.Changed;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.NoZone;
import app.topend.api.planning.application.port.in.Saved;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase;
import app.topend.api.planning.application.port.in.Unknown;
import app.topend.api.planning.application.port.out.OwnerZone;
import app.topend.api.planning.application.port.out.RequestStore;
import app.topend.api.planning.application.port.out.RuleOrderStore;
import app.topend.api.planning.application.port.out.RuleStore;
import app.topend.api.planning.application.port.out.TrainingPlanStore;
import app.topend.api.planning.domain.Broken;
import app.topend.api.planning.domain.Confirmed;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.Overridden;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.Rule;
import app.topend.api.planning.domain.RuleCheck;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/**
 * Every write appends one version; what is confirmed and what waits is worked out on read by
 * {@link Confirmed} and {@link TrainingPlanVersion#waiting}.
 */
@Service
public class TrainingPlansService implements TrainingPlansUseCase {

	private final TrainingPlanStore versions;

	private final RequestStore requests;

	private final RuleStore rules;

	private final RuleOrderStore orders;

	private final OwnerZone owner;

	private final PlanningGate gate;

	private final Clock clock;

	@Autowired
	public TrainingPlansService(TrainingPlanStore versions, RequestStore requests, RuleStore rules,
			RuleOrderStore orders, OwnerZone owner, PlanningGate gate) {
		this(versions, requests, rules, orders, owner, gate, Clock.systemUTC());
	}

	public TrainingPlansService(TrainingPlanStore versions, RequestStore requests, RuleStore rules,
			RuleOrderStore orders, OwnerZone owner, PlanningGate gate, Clock clock) {
		this.versions = versions;
		this.requests = requests;
		this.rules = rules;
		this.orders = orders;
		this.owner = owner;
		this.gate = gate;
		this.clock = clock;
	}

	@Override
	public Mono<Plans> plans() {
		return zone().flatMap(this::known)
			.map(known -> new Plans(known.today(), known.zone(), known.saved(), known.confirmed(),
					Stream.of(PlanKind.values()).flatMap(kind -> known.waiting(kind).stream()).toList()));
	}

	@Override
	public Mono<List<Broken>> check(List<DayDraft> days) {
		return zone().flatMap(zone -> {
			Days sent = DayDraft.days(required(days));
			return known(zone).map(known -> RuleCheck.broken(sent.from(known.today()), known.confirmed().days(),
					rules(known.rules())));
		});
	}

	@Override
	public Mono<Saved> propose(Proposal proposal, String author) {
		return zone().flatMap(this::known).flatMap(known -> {
			TrainingPlanVersion version = new TrainingPlanVersion(proposal.id(), proposal.planId(), null,
					Action.propose, proposal.kind(), known.today(), known.zone().getId(),
					proposal.days().from(known.today()), known.rules(), List.of(), proposal.written(), author, known.now());
			return this.versions.add(version).thenReturn(new Saved(version.planId(), version.id(), false));
		});
	}

	@Override
	public Mono<Saved> save(String planId, PlanDraft draft, String author) {
		return zone().flatMap(zone -> {
			DeviceIds.check(planId, "planId");
			DeviceIds.check(draft.id(), draft.after(), "id");
			Action action = action(draft.action());
			Days sent = draft.days() == null ? null : DayDraft.days(draft.days());
			return this.gate.write(known(zone).flatMap(known -> {
				Optional<TrainingPlanVersion> there = known.saved()
					.stream()
					.filter(version -> version.id().equals(draft.id()))
					.findFirst();
				if (there.isPresent()) {
					if (!there.get().planId().equals(planId) || there.get().action() != action) {
						throw new Refused("id");
					}
					return Mono.just(new Saved(planId, draft.id(), true));
				}
				return this.versions.add(next(known, known.last(planId, draft), action, sent, draft, author))
					.thenReturn(new Saved(planId, draft.id(), false));
			}));
		});
	}

	private static Action action(String name) {
		return Stream.of(Action.values())
			.filter(action -> action != Action.propose && action.name().equals(name))
			.findFirst()
			.orElseThrow(() -> new Refused("action"));
	}

	private static <T> List<T> required(List<T> days) {
		if (days == null) {
			throw new Refused("days");
		}
		return days;
	}

	private static List<Rule> rules(List<KeptRule> kept) {
		return kept.stream().map(KeptRule::rule).toList();
	}

	private static TrainingPlanVersion next(Known known, TrainingPlanVersion last, Action action, Days sent,
			PlanDraft draft, String author) {
		Content content = switch (action) {
			case edit, confirm -> answered(known, last, action, sent, draft.broken());
			case reject -> {
				known.requireWaiting(last);
				yield new Content(last.days(), last.rules(), List.of());
			}
			case change -> changed(known, last, sent, draft.broken());
			case remove -> removed(known, last, sent);
			case propose -> throw new Refused("action");
		};
		return new TrainingPlanVersion(draft.id(), last.planId(), last.id(), action, last.kind(), known.today(),
				known.zone().getId(), content.days(), content.rules(), content.overridden(), null, author, known.now());
	}

	private static Content answered(Known known, TrainingPlanVersion last, Action action, Days sent,
			List<String> named) {
		known.requireWaiting(last);
		Days left = last.days().from(known.today());
		requireWithin(sent, last.days().dates());
		Days plan = sent == null ? left : left.with(sent.from(known.today()));
		if (action == Action.edit) {
			return new Content(plan, known.rules(), List.of());
		}
		return new Content(plan, known.rules(), known.override(List.of(), plan, plan, named));
	}

	private static Content changed(Known known, TrainingPlanVersion last, Days sent, List<String> named) {
		known.requireConfirmed(last);
		if (sent == null) {
			throw new Refused("days");
		}
		requireWithin(sent, known.confirmed().datesOf(last.planId(), known.saved()));
		Days changed = known.confirmed().changed(sent.from(known.today()));
		if (changed.dates().isEmpty()) {
			throw new Refused("days");
		}
		Days whole = known.confirmed().ofPlan(last.planId(), known.saved()).with(changed);
		return new Content(changed, known.rules(), known.override(last.overridden(), changed, whole, named));
	}

	/** A removal is checked against nothing new; an earlier override stays while the days left break its rule. */
	private static Content removed(Known known, TrainingPlanVersion last, Days sent) {
		Days left = known.requireConfirmed(last);
		requireWithin(sent, left.dates());
		Days removed = sent == null ? left : left.only(sent::covers);
		if (removed.dates().isEmpty()) {
			throw new Refused("days");
		}
		Days whole = known.confirmed().ofPlan(last.planId(), known.saved()).without(removed.dates());
		return new Content(removed, last.rules(),
				Overridden.after(last.overridden(), Days.NONE, whole, known.confirmed().days().without(removed.dates()),
						rules(last.rules()), known.now()));
	}

	private static void requireWithin(Days sent, Collection<LocalDate> dates) {
		if (sent != null && !dates.containsAll(sent.dates())) {
			throw new Refused("days");
		}
	}

	private record Content(Days days, List<KeptRule> rules, List<Overridden> overridden) {
	}

	private Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(NoZone::new));
	}

	private Mono<Known> known(ZoneId zone) {
		return Mono.zip(this.versions.all().collectList(), this.requests.all().collectList(),
				PlanRulesService.present(this.rules, this.orders)).map(read -> {
					Instant now = this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
					List<TrainingPlanVersion> saved = read.getT1();
					return new Known(zone, LocalDate.ofInstant(now, zone),
							SavedTimes.after(now, saved.stream().map(TrainingPlanVersion::savedAt)), saved,
							Confirmed.of(saved), read.getT2(), read.getT3().stream().map(KeptRule::of).toList());
				});
	}

	/**
	 * What is saved at the time of a call.
	 *
	 * @param now the time to save with, later than every version
	 */
	private record Known(ZoneId zone, LocalDate today, Instant now, List<TrainingPlanVersion> saved,
			Confirmed confirmed, List<PlanRequest> requests, List<KeptRule> rules) {

		/** The present version of a plan, when it and the days it names are as the device saw them (R178). */
		TrainingPlanVersion last(String planId, PlanDraft draft) {
			TrainingPlanVersion last = this.saved.stream()
				.filter(version -> version.planId().equals(planId))
				.reduce((_, later) -> later)
				.orElseThrow(Unknown::new);
			if (!last.id().equals(draft.after())) {
				throw new Changed(last.savedAt());
			}
			Optional<TrainingPlanVersion> set = this.confirmed
				.lastOn(TrainingPlanVersion.datesNamed(planId, this.saved));
			if (!Objects.equals(set.map(TrainingPlanVersion::id).orElse(null), draft.seen())) {
				throw new Changed(set.orElse(last).savedAt());
			}
			return last;
		}

		Optional<TrainingPlanVersion> waiting(PlanKind kind) {
			return TrainingPlanVersion.waiting(this.saved, kind, this.today, asked(kind).orElse(null));
		}

		private Optional<Instant> asked(PlanKind kind) {
			return this.requests.stream()
				.filter(request -> request.kind() == kind)
				.map(PlanRequest::askedAt)
				.max(Comparator.naturalOrder());
		}

		void requireWaiting(TrainingPlanVersion last) {
			if (waiting(last.kind()).filter(last::equals).isPresent()) {
				return;
			}
			if (last.action() == Action.propose || last.action() == Action.edit) {
				replacedAt(last).ifPresent(at -> {
					throw new Changed(at);
				});
			}
			throw new Unknown();
		}

		/** When a newer plan of the kind was asked for or written. */
		private Optional<Instant> replacedAt(TrainingPlanVersion last) {
			Instant proposed = this.saved.stream()
				.filter(version -> version.planId().equals(last.planId()))
				.findFirst()
				.orElse(last)
				.savedAt();
			return Stream.concat(asked(last.kind()).stream(), this.saved.stream()
				.filter(version -> version.kind() == last.kind() && version.action() == Action.propose)
				.map(TrainingPlanVersion::savedAt)).filter(proposed::isBefore).max(Comparator.naturalOrder());
		}

		/** The confirmed days of the plan from today on. */
		Days requireConfirmed(TrainingPlanVersion last) {
			Days left = this.confirmed.ofPlan(last.planId(), this.saved).from(this.today);
			if (left.dates().isEmpty()) {
				throw new Unknown();
			}
			return left;
		}

		/** The overrides to save; a broken rule the owner did not see is refused with all of them (R83). */
		List<Overridden> override(List<Overridden> earlier, Days sent, Days whole, List<String> named) {
			List<Rule> rules = rules(this.rules);
			List<Broken> broken = RuleCheck.broken(sent, this.confirmed.days(), rules);
			if (broken.stream().anyMatch(one -> named == null || !named.contains(one.rule().id()))) {
				throw new BreaksRules(broken);
			}
			return Overridden.after(earlier, sent, whole, this.confirmed.days(), rules, this.now);
		}

		private static List<Rule> rules(List<KeptRule> kept) {
			return TrainingPlansService.rules(kept);
		}

	}

}
