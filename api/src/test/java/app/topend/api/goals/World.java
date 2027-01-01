package app.topend.api.goals;

import java.time.Clock;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.MadeFor;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.goals.adapter.out.care.PlanValues;
import app.topend.api.goals.adapter.out.nutrition.MealValues;
import app.topend.api.goals.adapter.out.nutrition.WeighInValues;
import app.topend.api.goals.adapter.out.wearable.WatchValues;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.Sources;
import app.topend.api.goals.application.StandingsService;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.application.port.out.SourceEraseStore;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.SourceErase;
import app.topend.api.goals.domain.Standing;
import app.topend.api.goals.domain.Tick;
import app.topend.api.goals.domain.TypedNumber;
import app.topend.api.goals.domain.Week;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.weight.WeighIns;
import app.topend.api.wearable.InMemoryWatch;
import app.topend.api.wearable.application.WatchDaysService;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.WatchDay;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Goals and habits over sources that a test fills: the watch's saved days are real, meals, weigh-ins and
 * plans answer from maps. The real adapters stand between them and the use case.
 */
class World {

	static final String OWNER = "owner-sub";

	final Map<LocalDate, Meal.Totals> meals = new HashMap<>();

	final Map<LocalDate, Double> kg = new HashMap<>();

	final InMemoryWatch watch = new InMemoryWatch();

	final List<KnownPlan> known = new ArrayList<>();

	/** The marks of the plan {@code cr}, one item a day; null is not marked. */
	final Map<LocalDate, MarkState> marks = new HashMap<>();

	final Map<String, SourceErase> erases = new HashMap<>();

	final SourceEraseStore eraseStore = new SourceEraseStore() {

		@Override
		public Flux<SourceErase> all() {
			return Flux.defer(() -> Flux.fromIterable(List.copyOf(World.this.erases.values())));
		}

		@Override
		public Mono<Void> save(SourceErase note) {
			return Mono.fromRunnable(() -> World.this.erases.put(note.id(), note));
		}

	};

	long targetKcal = 2500;

	SyncUseCase.WhyStopped whyStopped;

	ZoneId zone = ZoneId.of("Europe/Berlin");

	Instant now = Instant.parse("2026-12-30T12:00:00Z");

	final Clock clock = ((InstantSource) () -> this.now).withZone(ZoneOffset.UTC);

	final ConsumptionUseCase consumption = Mockito.mock(ConsumptionUseCase.class);

	final TargetsUseCase targets = Mockito.mock(TargetsUseCase.class);

	final WeighInsUseCase weighIns = Mockito.mock(WeighInsUseCase.class);

	final WatchDaysUseCase watchDays = Mockito.spy(new WatchDaysService(this.watch.dayStore, this.watch.activityStore,
			() -> Mono.just(this.zone)));

	final SyncUseCase sync = Mockito.mock(SyncUseCase.class);

	final DaysUseCase careDays = Mockito.mock(DaysUseCase.class);

	final PlansUseCase plans = Mockito.mock(PlansUseCase.class);

	final GoalsService goals;

	final HabitsService habits;

	final StandingsService standings;

	World() {
		BDDMockito.given(this.consumption.days(BDDMockito.any(), BDDMockito.any(), BDDMockito.any()))
			.willAnswer(asked -> Mono.just(days(asked.getArgument(0), asked.getArgument(1)).map(this::eaten).toList()));
		BDDMockito.given(this.targets.targets(BDDMockito.any(), BDDMockito.any()))
			.willAnswer(asked -> Mono.just(days(asked.getArgument(0), asked.getArgument(1)).map(this::target).toList()));
		BDDMockito.given(this.weighIns.weighIns())
			.willAnswer(asked -> Mono.just(this.kg.entrySet()
				.stream()
				.map(day -> new WeighIns.Weighed("w-" + day.getKey(), day.getKey(), day.getValue()))
				.toList()));
		BDDMockito.given(this.sync.whyStopped()).willAnswer(asked -> Mono.justOrEmpty(this.whyStopped));
		BDDMockito.given(this.plans.known()).willAnswer(asked -> Mono.just(List.copyOf(this.known)));
		BDDMockito.given(this.careDays.days(BDDMockito.any(), BDDMockito.any()))
			.willAnswer(asked -> Mono.just(new DaysUseCase.Days(today(), this.zone.getId(), null, null,
					days(asked.getArgument(0), asked.getArgument(1)).map(this::marked).toList())));
		InMemoryRecordStore<GoalVersion> goalVersions = InMemoryRecordStore.ofVersions();
		InMemoryRecordStore<TypedNumber> numbers = InMemoryRecordStore.ofEntries();
		InMemoryRecordStore<HabitVersion> habitVersions = InMemoryRecordStore.ofVersions();
		InMemoryRecordStore<Tick> ticks = InMemoryRecordStore.ofEntries();
		InMemoryRecordStore<Session> sessions = InMemoryRecordStore.ofEntries();
		InMemoryOrderStore orders = new InMemoryOrderStore();
		OwnerZone owner = () -> Mono.justOrEmpty(this.zone);
		this.goals = new GoalsService(goalVersions, numbers, orders, owner, this.clock);
		this.habits = new HabitsService(habitVersions, ticks, sessions, orders, owner, this.clock);
		WatchValues watchValues = new WatchValues(this.watchDays, this.sync);
		PlanValues planValues = new PlanValues(this.careDays, this.plans);
		this.standings = new StandingsService(goalVersions, numbers, habitVersions, ticks, sessions, orders, owner,
				new Sources(List.of(new WeighInValues(this.weighIns), new MealValues(this.consumption, this.targets),
						watchValues, planValues), this.eraseStore),
				watchValues, planValues, this.clock);
	}

	static Stream<LocalDate> days(LocalDate from, LocalDate to) {
		return from.datesUntil(to.plusDays(1));
	}

	LocalDate today() {
		return LocalDate.ofInstant(this.now, this.zone);
	}

	void on(LocalDate day) {
		this.now = day.atTime(13, 0).atZone(this.zone).toInstant();
	}

	private ConsumptionUseCase.Day eaten(LocalDate date) {
		Meal.Totals totals = this.meals.get(date);
		return totals == null ? new ConsumptionUseCase.Day(date, Meal.Totals.ZERO, List.of())
				: new ConsumptionUseCase.Day(date, totals, List.of(new Meal("m", "p", null, OWNER,
						date.atTime(12, 0).toInstant(ZoneOffset.UTC), 1, List.of(), totals, null, Instant.EPOCH, null, false)));
	}

	private DayTarget target(LocalDate date) {
		return new DayTarget(date, null, null, null, false, this.targetKcal, 0, 0, 0, 0, 0, null, 0, 0, false, 80, date,
				null);
	}

	private CareDay marked(LocalDate date) {
		List<CareDay.Item> items = this.known.stream().noneMatch(plan -> plan.runsOn(date)) ? List.of()
				: List.of(new CareDay.Item("cr", "cr-1", DayPart.morning, new MadeFor(Kind.supplement, "Creatine", 5.0, "g", 1, null, null,
						List.of()), mark(date)));
		return new CareDay(date, items, List.of());
	}

	private Mark mark(LocalDate date) {
		MarkState state = this.marks.get(date);
		return state == null ? null : new Mark("k-" + date, null, "cr", "cr-1", date, DayPart.morning, state, List.of(), null,
				Instant.EPOCH, OWNER, Instant.EPOCH);
	}

	void creatine(KnownPlan.State state, LocalDate lastDay, KnownPlan.Gap... gaps) {
		this.known.clear();
		this.known.add(new KnownPlan("cr", "Creatine", Kind.supplement, LocalDate.of(2026, 1, 1), lastDay,
				List.of(gaps), state));
	}

	void eat(LocalDate date, double kcal, double protein) {
		this.meals.put(date, new Meal.Totals(kcal, protein, 200, 70));
	}

	/** A complete day whose night began at 23:00 and ended at 07:00 in the owner's zone. */
	void night(LocalDate date, int minutesAsleep) {
		save(date, minutesAsleep, true);
	}

	void save(LocalDate date, int minutesAsleep, boolean complete) {
		Night night = new Night(date.minusDays(1).atTime(23, 0).atZone(this.zone).toInstant(),
				date.atTime(7, 0).atZone(this.zone).toInstant(), 60, minutesAsleep - 150, 90, 10, null, 80);
		this.watch.days.put(date, new SavedDay(new WatchDay(date, night, 20, new Hrv(50, null, null, null),
				new BodyBattery(30, 85), 52), true, complete, this.now, true));
	}

	void train(String id, LocalDate date, String kind, int minutes) {
		this.watch.activities.put(id, new SavedActivity(new Activity(id, kind, date.atTime(18, 0).atZone(this.zone).toInstant(),
				date.atTime(18, 0), minutes * 60L, 5000.0, 400, 100, null, null, 50.0, null, null, null), this.now));
	}

	void goal(String id, String measure, double start, double target, LocalDate end) {
		goal(id, new GoalDraft(measure, null, null, measure.equals("plan") ? "cr" : null, null,
				measure.equals("typed") ? "Bench press" : null, "reach", start, target, end, null));
	}

	void goal(String id, GoalDraft draft) {
		this.goals.create(id, id + "-1", draft, OWNER).block();
	}

	void habit(String id, HabitDraft draft) {
		this.habits.create(id, id + "-1", draft, OWNER).block();
	}

	/** Days on which {@code measure} is at least {@code least}. */
	void habit(String id, String measure, double least, double days) {
		habit(id, new HabitDraft(measure, null, null, measure.equals("plan") ? "cr" : null,
				measure.equals("tick") ? "Read" : null, null, "days", "least", least, days));
	}

	void yoga(String id, String kind, String how, double total) {
		habit(id, new HabitDraft("training", kind, how, null, null, null, "week", "least", total, null));
	}

	void session(String habit, String id, LocalDate date, double minutes) {
		this.habits.session(habit, new EntryDraft(id, null, null, date, null, minutes, null, null, 0L), OWNER).block();
	}

	Standing standing(String goal) {
		return this.standings.goal(goal).block().goal().standing();
	}

	Habit.Result result(String habit) {
		return this.standings.habit(habit).block().habit().result();
	}

	Week week(String habit) {
		return result(habit).weeks().getLast();
	}

}
