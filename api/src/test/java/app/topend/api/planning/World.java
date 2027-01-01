package app.topend.api.planning;

import java.time.Clock;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;

import app.topend.api.planning.application.OverviewService;
import app.topend.api.planning.application.PlanRecordsReader;
import app.topend.api.planning.application.PlanRequests;
import app.topend.api.planning.application.PlanRulesService;
import app.topend.api.planning.application.PlanWriter;
import app.topend.api.planning.application.PlanningGate;
import app.topend.api.planning.application.TrainingPlansService;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.DayDraft.AimDraft;
import app.topend.api.planning.application.port.in.DayDraft.SessionDraft;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.application.port.in.Saved;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.PlanDraft;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Plans;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Proposal;
import app.topend.api.planning.application.port.out.AimSource;
import app.topend.api.planning.application.port.out.FoodSource;
import app.topend.api.planning.application.port.out.OwnerZone;
import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.application.port.out.RequestStore;
import app.topend.api.planning.application.port.out.RuleOrderStore;
import app.topend.api.planning.application.port.out.RuleStore;
import app.topend.api.planning.application.port.out.TrainingPlanStore;
import app.topend.api.planning.application.port.out.WatchSource;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Aims;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.Fixed;
import app.topend.api.planning.domain.Food;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.RuleOrder;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import app.topend.api.planning.domain.Trained;
import app.topend.api.planning.domain.WatchedDay;
import app.topend.api.planning.domain.Weighed;
import app.topend.api.planning.domain.Written;
import app.topend.api.planning.domain.Written.BuiltFrom;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import reactor.test.scheduler.VirtualTimeScheduler;

/** The use cases over stores in memory, with a clock and a zone the test moves; every value is invented. */
public class World {

	public static final String OWNER = "100000000000000000001";

	public static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

	public static final LocalDate MON = LocalDate.of(2027, 1, 4);

	public static final LocalDate TUE = MON.plusDays(1);

	public static final LocalDate WED = MON.plusDays(2);

	public static final LocalDate THU = MON.plusDays(3);

	public static final LocalDate FRI = MON.plusDays(4);

	public static final LocalDate SAT = MON.plusDays(5);

	public static final LocalDate SUN = MON.plusDays(6);

	public static final AimDraft GOAL = new AimDraft("goal", "goal-1");

	public static final RuleDraft NO_TWO_HARD = new RuleDraft("hard", null, null, null, null, null, null);

	public static final RuleDraft NO_NIGHTS = new RuleDraft("window", null,
			List.of("MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"), null, "21:00",
			"07:00", null);

	public static final Written WRITTEN = new Written(null, List.of(new BuiltFrom("nights", 14, 13)),
			List.of(new Aim(Aim.Kind.goal, "goal-1")), new Made("claude-sonnet-5-6", 38, 5200, 1));

	final List<RuleVersion> ruleRecords = new ArrayList<>();

	final List<RuleOrder> orderRecords = new ArrayList<>();

	final List<PlanRequest> requestRecords = new ArrayList<>();

	final List<TrainingPlanVersion> planRecords = new ArrayList<>();

	/** What goals know, those that may be sent. */
	public final List<Named> named = new ArrayList<>();

	public boolean hidden;

	/** What the watch gave; a day that is not in it was never fetched. */
	public final Map<LocalDate, WatchedDay> watched = new TreeMap<>();

	public Instant now = at(MON, "08:00");

	public ZoneId zone = BERLIN;

	private final InstantSource clock = () -> this.now;

	final TrainingPlanStore planStore;

	final RequestStore requestStore;

	public final PlanRulesService rules;

	public final TrainingPlansService plans;

	public OverviewService overview;

	public PlanRequests requests;

	public PlanWriter writer;

	/** The AI, by the task it is given; until a test says what it answers it never does. */
	public Function<String, Mono<PlanAi.Reply>> ai = task -> Mono.never();

	/** Every task the AI was given. */
	public final List<String> tasks = new ArrayList<>();

	/** The limits of time run on it; it moves only when the test says so. */
	public final VirtualTimeScheduler timer = VirtualTimeScheduler.create();

	private final PlanningGate gate = new PlanningGate();

	private final RuleStore ruleStore;

	World() {
		this(null, null, null, null);
	}

	/** Over the given stores, or stores in memory when they are null. */
	public World(RuleStore ruleStore, RuleOrderStore orderStore, RequestStore requestStore,
			TrainingPlanStore planStore) {
		this.ruleStore = ruleStore != null ? ruleStore : new RulesInMemory();
		RuleOrderStore orders = orderStore != null ? orderStore : new OrderInMemory();
		this.requestStore = requestStore != null ? requestStore : new RequestsInMemory();
		this.planStore = planStore != null ? planStore : new PlansInMemory();
		OwnerZone owner = () -> Mono.justOrEmpty(this.zone);
		this.rules = new PlanRulesService(this.ruleStore, orders, owner, this.gate, utc());
		this.plans = new TrainingPlansService(this.planStore, this.requestStore, this.ruleStore, orders, owner,
				this.gate, utc());
		start(new ScriptedAi());
	}

	private Clock utc() {
		return this.clock.withZone(ZoneOffset.UTC);
	}

	/** Starts what lives as long as the service does, as a restart at this time of the world would. */
	public void start(PlanAi ai) {
		AimsInMemory aims = new AimsInMemory();
		WatchSource watch = (from, to, zone) -> Mono.just(from.datesUntil(to.plusDays(1))
			.map(date -> this.watched.getOrDefault(date, new WatchedDay(date, false, null, List.of())))
			.toList());
		this.requests = new PlanRequests(this.requestStore, this.gate, utc());
		this.overview = new OverviewService(this.plans, this.requests, this.ruleStore, aims, watch);
		this.writer = new PlanWriter(this.requests, this.plans, this.rules, aims,
				new PlanRecordsReader(this.plans, this.rules, aims, new NoFood(), watch), ai, this.gate, utc(),
				Schedulers.immediate(), this.timer);
	}

	public void restart() {
		start(new ScriptedAi());
	}

	private class ScriptedAi implements PlanAi {

		@Override
		public Mono<Reply> write(PlanRecords records, String task) {
			World.this.tasks.add(task);
			return World.this.ai.apply(task);
		}

		@Override
		public String model() {
			return "asked-model";
		}

	}

	private static final class NoFood implements FoodSource {

		@Override
		public Mono<List<Food>> food(LocalDate from, LocalDate to, ZoneId zone) {
			return Mono.just(List.of());
		}

		@Override
		public Mono<List<Weighed>> weighIns(LocalDate from, LocalDate to) {
			return Mono.just(List.of());
		}

		@Override
		public Mono<Fixed> fixed() {
			return Mono.just(new Fixed(Collections.nCopies(7, DayType.easy), List.of()));
		}

	}

	public void watched(LocalDate date, boolean complete, Trained... activities) {
		this.watched.put(date, new WatchedDay(date, complete, null, List.of(activities)));
	}

	/** A moment on the clocks of Berlin. */
	public static Instant at(LocalDate date, String time) {
		return LocalDateTime.parse(date + "T" + time).atZone(BERLIN).toInstant();
	}

	public static SessionDraft session(String start, String kind, int minutes, String effort) {
		return new SessionDraft(start, kind, minutes, effort, "Invented.", GOAL);
	}

	public static DayDraft day(LocalDate date, SessionDraft... sessions) {
		return new DayDraft(date, List.of(sessions));
	}

	/** Days in a row: H is a hard one, E an easy one, R a rest day. */
	public static List<DayDraft> days(LocalDate first, String types) {
		List<DayDraft> days = new ArrayList<>();
		for (int i = 0; i < types.length(); i++) {
			days.add(switch (types.charAt(i)) {
				case 'H' -> day(first.plusDays(i), session("18:00", "Intervals", 60, "hard"));
				case 'E' -> day(first.plusDays(i), session("18:00", "Run", 40, "easy"));
				default -> day(first.plusDays(i));
			});
		}
		return days;
	}

	public void propose(String planId, PlanKind kind, List<DayDraft> days) {
		this.plans.propose(new Proposal(planId + "-1", planId, kind, DayDraft.days(days), WRITTEN), OWNER).block();
	}

	/** Answers with what a device that has just read the plans sends. */
	public Mono<Saved> save(String planId, String id, String action, List<DayDraft> days, String... broken) {
		return this.plans.save(planId, draft(planId, id, action, days, broken), OWNER);
	}

	public PlanDraft draft(String planId, String id, String action, List<DayDraft> days, String... broken) {
		Plans plans = this.plans.plans().block();
		String after = plans.saved()
			.stream()
			.filter(version -> version.planId().equals(planId))
			.reduce((_, later) -> later)
			.map(TrainingPlanVersion::id)
			.orElse("none");
		return new PlanDraft(id, after, plans.seen(planId), action, days, Arrays.asList(broken));
	}

	public void confirm(String planId, PlanKind kind, List<DayDraft> days) {
		propose(planId, kind, days);
		save(planId, planId + "-2", "confirm", null).block();
	}

	public void rule(String id, RuleDraft draft) {
		this.rules.create(id, id + "-1", draft, OWNER).block();
	}

	public void ask(String id, PlanKind kind, LocalDate first, LocalDate last) {
		this.requestStore.save(new PlanRequest(id, kind, first, last, LocalDate.ofInstant(this.now, this.zone),
				this.zone.getId(), this.now, null, null, null, null, OWNER, this.now)).block();
	}

	/** The type of each day that is confirmed. */
	public Map<LocalDate, String> types() {
		Map<LocalDate, String> types = new TreeMap<>();
		Plans plans = this.plans.plans().block();
		plans.confirmed().days().dates().forEach(date -> types.put(date, plans.confirmed().days().type(date).name()));
		return types;
	}

	public TrainingPlanVersion last() {
		return this.plans.plans().block().saved().getLast();
	}

	private class AimsInMemory implements AimSource {

		@Override
		public Mono<Aims> aims() {
			return Mono.fromSupplier(() -> new Aims(List.copyOf(World.this.named), World.this.hidden));
		}

		@Override
		public Mono<List<AimResult>> results() {
			return aims().map(aims -> aims.active()
				.stream()
				.map(named -> new AimResult(named.aim(), named.name(), "asks something", "on track"))
				.toList());
		}

	}

	private class RulesInMemory implements RuleStore {

		@Override
		public Mono<Void> add(RuleVersion version) {
			return Mono.fromRunnable(() -> World.this.ruleRecords.add(version));
		}

		@Override
		public Flux<RuleVersion> all() {
			return Flux.defer(() -> Flux.fromIterable(List.copyOf(World.this.ruleRecords)));
		}

	}

	private class OrderInMemory implements RuleOrderStore {

		@Override
		public Mono<RuleOrder> find() {
			return Flux.defer(() -> Flux.fromIterable(List.copyOf(World.this.orderRecords))).takeLast(1).next();
		}

		@Override
		public Mono<Void> save(RuleOrder order) {
			return Mono.fromRunnable(() -> World.this.orderRecords.add(order));
		}

	}

	private class RequestsInMemory implements RequestStore {

		@Override
		public Mono<Void> save(PlanRequest request) {
			return Mono.fromRunnable(() -> {
				World.this.requestRecords.removeIf(there -> there.id().equals(request.id()));
				World.this.requestRecords.add(request);
			});
		}

		@Override
		public Flux<PlanRequest> all() {
			return Flux.defer(() -> Flux.fromIterable(List.copyOf(World.this.requestRecords)));
		}

	}

	private class PlansInMemory implements TrainingPlanStore {

		@Override
		public Mono<Void> add(TrainingPlanVersion version) {
			return Mono.fromRunnable(() -> World.this.planRecords.add(version));
		}

		@Override
		public Flux<TrainingPlanVersion> all() {
			return Flux.defer(() -> Flux.fromIterable(List.copyOf(World.this.planRecords)));
		}

		@Override
		public Flux<TrainingPlanVersion> setting(LocalDate from, LocalDate to) {
			return all()
				.filter(version -> List.of(Action.confirm, Action.change, Action.remove).contains(version.action()))
				.filter(version -> version.days()
					.dates()
					.stream()
					.anyMatch(date -> !date.isBefore(from) && !date.isAfter(to)));
		}

	}

}
