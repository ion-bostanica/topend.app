package app.topend.api.care.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.application.port.out.MarkStore;
import app.topend.api.care.application.port.out.OwnerZone;
import app.topend.api.care.application.port.out.PlanStore;
import app.topend.api.care.application.port.out.UseStore;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkDraft;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.Use;
import app.topend.api.care.domain.UseDraft;
import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; what counts is worked out on read by {@link CareDay#of}. */
@Service
public class DaysService implements DaysUseCase {

	private final PlanStore plans;

	private final MarkStore marks;

	private final UseStore uses;

	private final OwnerZone owner;

	private final Clock clock;

	@Autowired
	public DaysService(PlanStore plans, MarkStore marks, UseStore uses, OwnerZone owner) {
		this(plans, marks, uses, owner, Clock.systemUTC());
	}

	public DaysService(PlanStore plans, MarkStore marks, UseStore uses, OwnerZone owner, Clock clock) {
		this.plans = plans;
		this.marks = marks;
		this.uses = uses;
		this.owner = owner;
		this.clock = clock;
	}

	@Override
	public Mono<Days> days(LocalDate from, LocalDate to) {
		return zone().flatMap(zone -> {
			LocalDate today = LocalDate.ofInstant(now(), zone);
			if (to.isBefore(from) || to.isAfter(today)) {
				throw new BadRange();
			}
			return Mono
				.zip(this.plans.all().collectList(), this.marks.between(from, to).collectList(),
						this.uses.all().collectList())
				.map(saved -> {
					List<Plan> live = Plan.all(saved.getT1());
					List<Use> standing = Use.standing(saved.getT3());
					Map<LocalDate, List<Mark>> marks = saved.getT2().stream().collect(Collectors.groupingBy(Mark::date));
					return new Days(today, zone.getId(),
							live.stream().map(Plan::start).min(Comparator.naturalOrder()).orElse(null),
							next(live, today),
							from.datesUntil(to.plusDays(1))
								.map(date -> CareDay.of(date, live, marks.getOrDefault(date, List.of()), standing))
								.toList());
				});
		});
	}

	private static Next next(List<Plan> live, LocalDate today) {
		return live.stream()
			.map(plan -> plan.nextDueAfter(today))
			.flatMap(Optional::stream)
			.min(Comparator.naturalOrder())
			.map(date -> new Next(
					CareDay.of(date, live, List.of(), List.of()).items().getFirst().madeFor().name(), date))
			.orElse(null);
	}

	@Override
	public Mono<Boolean> mark(MarkDraft draft, String author) {
		return zone().flatMap(zone -> {
			DeviceIds.check(draft.id(), draft.after(), "id");
			Mono<Boolean> repeated = this.marks.find(draft.id()).map(there -> repeats(draft.repeats(there)));
			return repeated.switchIfEmpty(Mono.defer(() -> {
				LocalDate date = draft.checkedDate();
				return Mono
					.zip(this.plans.ofPlan(draft.planId()).collectList(),
							this.marks.between(date, date).collectList())
					.map(saved -> {
						Instant now = now();
						return draft.mark(saved.getT1(), saved.getT2(), LocalDate.ofInstant(now, zone), now,
								SavedTimes.after(now, saved.getT2().stream().map(Mark::savedAt)), author);
					})
					.flatMap(this.marks::add)
					.flatMap(added -> added ? Mono.just(false) : repeated);
			}));
		});
	}

	@Override
	public Mono<Boolean> use(UseDraft draft, String author) {
		return zone().flatMap(zone -> {
			DeviceIds.check(draft.id(), draft.after(), "id");
			DeviceIds.check(draft.useId(), "useId");
			Mono<Boolean> repeated = this.uses.find(draft.id()).map(there -> repeats(draft.repeats(there)));
			return repeated.switchIfEmpty(Mono.defer(() -> Mono
				.zip(this.plans.ofPlan(draft.planId()).collectList(), this.uses.ofUse(draft.useId()).collectList())
				.map(saved -> {
					Instant now = now();
					return draft.use(saved.getT1(), saved.getT2(), LocalDateTime.ofInstant(now, zone), now,
							SavedTimes.after(now, saved.getT2().stream().map(Use::savedAt)), author);
				})
				.flatMap(this.uses::add)
				.flatMap(added -> added ? Mono.just(false) : repeated)));
		});
	}

	private static boolean repeats(boolean same) {
		if (!same) {
			throw new Refused("id");
		}
		return true;
	}

	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

	private Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(PlansUseCase.NoZone::new));
	}

}
