package app.topend.api.planning;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Stream;

import app.topend.api.care.application.DaysService;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.application.port.out.MarkStore;
import app.topend.api.care.application.port.out.PlanStore;
import app.topend.api.care.application.port.out.UseStore;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkDraft;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.dependency.application.DependencyService;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.goals.adapter.out.care.PlanValues;
import app.topend.api.goals.adapter.out.nutrition.MealValues;
import app.topend.api.goals.adapter.out.nutrition.WeighInValues;
import app.topend.api.goals.adapter.out.wearable.WatchValues;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.Sources;
import app.topend.api.goals.application.StandingsService;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.application.port.out.SourceEraseStore;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.SourceErase;
import app.topend.api.goals.domain.Tick;
import app.topend.api.goals.domain.TypedNumber;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.FastingWindow;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.nutrition.domain.weight.WeighIns;
import app.topend.api.planning.adapter.out.goals.PlanningGoals;
import app.topend.api.planning.adapter.out.nutrition.PlanningFood;
import app.topend.api.planning.adapter.out.wearable.PlanningWatch;
import app.topend.api.planning.application.PlanRecordsReader;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.DayDraft.AimDraft;
import app.topend.api.planning.application.port.in.DayDraft.SessionDraft;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Aims;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.Written.BuiltFrom;
import app.topend.api.wearable.InMemoryWatch;
import app.topend.api.wearable.application.WatchDaysService;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.WatchDay;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.OWNER;
import static app.topend.api.planning.World.THU;
import static app.topend.api.planning.World.WED;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/**
 * What goes to the AI, read by the real adapters from every kind of record the owner can have (R163,
 * AE20). Every name and value is invented.
 */
class PlanRecordsTest {

	private static final ZoneId ZONE = World.BERLIN;

	private static final Clock NOON = Clock.fixed(World.at(THU, "12:00"), ZoneOffset.UTC);

	private static final Clock LONG_AGO = Clock.fixed(World.at(THU.minusDays(40), "12:00"), ZoneOffset.UTC);

	private final World world = new World();

	private final InMemoryWatch watch = new InMemoryWatch();

	private final Map<LocalDate, Meal.Totals> eaten = new HashMap<>();

	private final Map<LocalDate, Double> kg = new HashMap<>();

	private final Kept<GoalVersion> goalVersions = new Kept<>(GoalVersion::id, GoalVersion::goalId,
			GoalVersion::savedAt);

	private final Kept<HabitVersion> habitVersions = new Kept<>(HabitVersion::id, HabitVersion::habitId,
			HabitVersion::savedAt);

	private final Kept<TypedNumber> numbers = new Kept<>(TypedNumber::id, TypedNumber::of, TypedNumber::savedAt);

	private final Kept<Tick> ticks = new Kept<>(Tick::id, Tick::of, Tick::savedAt);

	private final Kept<Session> sessions = new Kept<>(Session::id, Session::of, Session::savedAt);

	private final OrderStore orders = new OrderStore() {

		@Override
		public Mono<ListOrder> find(String list) {
			return Mono.empty();
		}

		@Override
		public Mono<Void> save(ListOrder order) {
			return Mono.empty();
		}

	};

	private final CareInMemory care = new CareInMemory();

	private final PlansService carePlans = new PlansService(this.care, () -> Mono.just(ZONE), LONG_AGO);

	private final DaysUseCase careDays = new DaysService(this.care, this.care.marks, this.care.uses,
			() -> Mono.just(ZONE), NOON);

	private final GoalsService goals = goals(NOON);

	private final HabitsService habits = habits(NOON);

	private PlanningGoals aims;

	private PlanRecordsReader reader;

	@BeforeEach
	void services() {
		this.world.now = World.at(THU, "12:00");
		ConsumptionUseCase meals = Mockito.mock(ConsumptionUseCase.class);
		BDDMockito.given(meals.days(BDDMockito.any(), BDDMockito.any(), BDDMockito.eq(ZONE)))
			.willAnswer(asked -> Mono.just(days(asked.getArgument(0), asked.getArgument(1)).map(this::day).toList()));
		TargetsUseCase targets = Mockito.mock(TargetsUseCase.class);
		BDDMockito.given(targets.targets(BDDMockito.any(), BDDMockito.any()))
			.willAnswer(asked -> Mono
				.just(days(asked.getArgument(0), asked.getArgument(1)).map(PlanRecordsTest::target).toList()));
		TargetSettings settings = Mockito.mock(TargetSettings.class);
		BDDMockito.given(settings.week()).willReturn(TargetSettings.DEFAULTS.week());
		BDDMockito.given(settings.fastingWindows())
			.willReturn(List.of(new FastingWindow(DayOfWeek.TUESDAY, LocalTime.of(20, 0), 16)));
		BDDMockito.given(targets.settings()).willReturn(Mono.just(new TargetsUseCase.Settings(settings, List.of())));
		WeighInsUseCase weighIns = Mockito.mock(WeighInsUseCase.class);
		BDDMockito.given(weighIns.weighIns())
			.willAnswer(asked -> Mono.just(this.kg.entrySet()
				.stream()
				.map(day -> new WeighIns.Weighed("w-" + day.getKey(), day.getKey(), day.getValue()))
				.toList()));
		SyncUseCase sync = Mockito.mock(SyncUseCase.class);
		BDDMockito.given(sync.whyStopped()).willReturn(Mono.empty());
		WatchDaysService watchDays = new WatchDaysService(this.watch.dayStore, this.watch.activityStore,
				() -> Mono.just(ZONE));
		WatchValues watchValues = new WatchValues(watchDays, sync);
		PlansUseCase plansNow = new PlansService(this.care, () -> Mono.just(ZONE), NOON);
		PlanValues planValues = new PlanValues(this.careDays, plansNow);
		StandingsService standings = new StandingsService(this.goalVersions, this.numbers, this.habitVersions,
				this.ticks, this.sessions, this.orders, () -> Mono.just(ZONE),
				new Sources(List.of(new WeighInValues(weighIns), new MealValues(meals, targets), watchValues, planValues),
						new NoErases()),
				watchValues, planValues, NOON);
		this.aims = new PlanningGoals(this.goals, this.habits, standings);
		this.reader = new PlanRecordsReader(this.world.plans, this.world.rules, this.aims,
				new PlanningFood(meals, targets, weighIns), new PlanningWatch(watchDays));
	}

	private GoalsService goals(Clock clock) {
		return new GoalsService(this.goalVersions, this.numbers, this.orders, () -> Mono.just(ZONE), clock);
	}

	private HabitsService habits(Clock clock) {
		return new HabitsService(this.habitVersions, this.ticks, this.sessions, this.orders, () -> Mono.just(ZONE),
				clock);
	}

	private static Stream<LocalDate> days(LocalDate from, LocalDate to) {
		return from.datesUntil(to.plusDays(1));
	}

	private ConsumptionUseCase.Day day(LocalDate date) {
		Meal.Totals totals = this.eaten.get(date);
		if (totals == null) {
			return new ConsumptionUseCase.Day(date, Meal.Totals.ZERO, List.of());
		}
		ConsumptionProposal.Item lasagne = new ConsumptionProposal.Item("Lasagne", 1L, 200, "g", false, 400, null,
				List.of(), 0.9);
		return new ConsumptionUseCase.Day(date, totals, List.of(new Meal("m-" + date, "p", null, OWNER,
				date.atTime(12, 0).toInstant(ZoneOffset.UTC), 1, List.of(lasagne), totals, null, Instant.EPOCH, null, false)));
	}

	private static DayTarget target(LocalDate date) {
		return new DayTarget(date, DayType.easy, null, null, false, 2750, 160, 87, 310, 1777, 0, null, 0, 0, false,
				91.3, date, null);
	}

	private void night(LocalDate date) {
		Night night = new Night(World.at(date.minusDays(1), "23:00"), World.at(date, "06:30"), 61, 262, 83, 14, null,
				82);
		this.watch.days.put(date, new SavedDay(new WatchDay(date, night, 20, new Hrv(57, 52, 66, "BALANCED"),
				new BodyBattery(24, 78), 49), true, date.isBefore(THU), this.world.now, true));
	}

	private void train(LocalDate date) {
		this.watch.activities.put("a-" + date, new SavedActivity(new Activity("a-" + date, "trail_running",
				World.at(date, "18:12"), date.atTime(18, 12), 2520L, 7100.0, 520, 82, 141, 167, 88.0, 3.1, 0.4, "TEMPO"),
				this.world.now));
	}

	private void goal(String id, String name, String measure, String plan, double start, double target) {
		this.goals
			.create(id, id + "-1", new GoalDraft(measure, null, null, plan, null, name, "reach", start, target,
					LocalDate.of(2027, 3, 31), null), OWNER)
			.block();
	}

	private void habit(String id, String text, String measure, String plan, double days) {
		this.habits
			.create(id, id + "-1", new HabitDraft(measure, null, null, plan, text, null, "days", "least",
					measure.equals("sleep") ? 420.0 : null, days), OWNER)
			.block();
	}

	private void medicine(String id, String kind, String name) {
		boolean routine = kind.equals("routine");
		this.carePlans.create(id, id + "-1", new PlanDraft(THU.minusDays(30), kind, name, "Hay fever", null,
				routine ? null : "mg", routine ? null : List.of(new PlanDraft.DoseDraft(THU.minusDays(30), 10.0)),
				"daily", null, null, List.of(new PlanDraft.SlotDraft("morning", null)), null,
				routine ? List.of(new PlanVersion.Step("s1", "Retinol")) : null), OWNER)
			.block();
	}

	private static DayDraft planned(LocalDate date, String reason, String goal) {
		return new DayDraft(date,
				List.of(new SessionDraft("18:00", "Intervals", 60, "hard", reason, new AimDraft("goal", goal))));
	}

	private String text() {
		return this.reader.read().block().text();
	}

	private void everything() {
		days(THU.minusDays(35), THU).forEach(date -> {
			night(date);
			train(date);
			this.eaten.put(date, new Meal.Totals(2612, 148, 290, 81));
			this.kg.put(date, 81.4);
		});
		medicine("cet", "medication", "Cetirizine");
		medicine("cre", "supplement", "Creatine");
		medicine("skin", "routine", "Evening skin care");
		this.careDays.mark(new MarkDraft("k-1", null, "cet", "cet-1", WED, "morning", "done", null, 0L), OWNER).block();
		track();
		goal("weight", "Lighter for the hills", "weight", null, 84, 78);
		goal("pills", "Hay fever under control", "plan", "cet", 5, 7);
		habit("sleep", "Seven hours", "sleep", null, 5);
		habit("cream", "Creatine habit", "plan", "cre", 6);
		habit("skin", null, "plan", "skin", 7);
		this.world.rule("hard", World.NO_TWO_HARD);
		this.world.rule("text", new RuleDraft("text", null, null, null, null, null, "Long runs\non Saturday"));
		this.world.confirm("week", PlanKind.week,
				List.of(planned(THU, "You slept 5:10 h before Old marathon goal.", "weight"),
						planned(THU.plusDays(2), "For Old marathon goal.", "erased")));
	}

	private static void track() {
		Kept<TrackVersion> versions = new Kept<>(TrackVersion::id, TrackVersion::trackId, TrackVersion::savedAt);
		Kept<app.topend.api.dependency.domain.Use> uses = new Kept<>(app.topend.api.dependency.domain.Use::id,
				app.topend.api.dependency.domain.Use::trackId, app.topend.api.dependency.domain.Use::savedAt);
		DependencyService tracks = new DependencyService(versions, uses, () -> Mono.just(ZONE), NOON);
		tracks
			.create("smoke", "smoke-1", new TrackDraft("stop", "Cigarettes", null, World.at(MON, "08:00"), List.of(),
					null, null), OWNER)
			.block();
		tracks
			.use("smoke", new app.topend.api.dependency.domain.UseDraft("u-1", null, null, null, World.at(WED, "09:00"),
					null, null), OWNER)
			.block();
		assertThat(uses.records).hasSize(1);
	}

	@Test
	void ae20NoMedicationRoutineMarkTrackOrMealIsInTheText() {
		everything();

		String text = text();

		assertThat(text).contains("Lighter for the hills", "Seven hours")
			.doesNotContainIgnoringCase("cetirizine")
			.doesNotContainIgnoringCase("creatine")
			.doesNotContainIgnoringCase("skin")
			.doesNotContainIgnoringCase("retinol")
			.doesNotContainIgnoringCase("hay fever")
			.doesNotContainIgnoringCase("cigarettes")
			.doesNotContainIgnoringCase("lasagne")
			.doesNotContainIgnoringCase("medication")
			.doesNotContainIgnoringCase("supplement");
	}

	@Test
	void theTextHoldsWhatIsAllowedAndNoBodyData() {
		everything();

		assertThat(text().lines()).contains("Today is Thursday 2027-01-07.",
				"- g1, goal \"Lighter for the hills\": body weight, reach 78 kg by 2027-03-31, from 84 kg on 2027-01-07."
						+ " Result: ahead, now 81.4 kg, planned by now 84 kg",
				"- must hold: No two hard days in a row", "- guidance: Long runs on Saturday",
				"- Thursday 2027-01-07, hard: 18:00 Intervals, 60 min, hard, for g1",
				"- Saturday 2027-01-09, hard: 18:00 Intervals, 60 min, hard, for another goal or habit",
				"- Monday: hard", "- Sunday: rest", "- Tuesday from 20:00 for 16 hours",
				"- Wednesday 2027-01-06: 81.4 kg",
				"- Wednesday 2027-01-06: 23:00 to 06:30, deep 61 min, light 262 min, REM 83 min, awake 14 min,"
						+ " sleep score 82 of 100, naps 20 min, heart rate variability 57 ms, usual range 52 to 66 ms,"
						+ " Body Battery at bedtime 24, Body Battery on waking 78, resting heart rate 49",
				"- Wednesday 2027-01-06: 18:12 trail_running, 42 min, 7.1 km, 438 kcal, average heart rate 141,"
						+ " highest heart rate 167, load 88, aerobic effect 3.1, anaerobic effect 0.4",
				"- Wednesday 2027-01-06, easy day: eaten 2612 kcal, protein 148 g, carbohydrate 290 g, fat 81 g;"
						+ " target 2750 kcal, protein 160 g, carbohydrate 310 g, fat 87 g")
			.anySatisfy(line -> assertThat(line)
				.startsWith("- h1, habit \"Seven hours\": time asleep, at least 420 min on 5 days of the week. Result: "));
		assertThat(text()).doesNotContainIgnoringCase("height")
			.doesNotContainIgnoringCase(" sex")
			.doesNotContain("91.3", "1777", ZONE.getId());
	}

	@Test
	void aReasonOfTheConfirmedPlanIsNotSentAgain() {
		everything();

		assertThat(text()).contains("Intervals").doesNotContain("Old marathon goal", "5:10", "erased");
	}

	@Test
	void nightsAndFoodReachBack14DaysActivitiesAndWeighIns28() {
		everything();

		PlanRecords records = this.reader.read().block();

		assertThat(records.today()).isEqualTo(THU);
		assertThat(records.nights()).hasSize(14).first().satisfies(night -> assertThat(night.date()).isEqualTo(THU.minusDays(13)));
		assertThat(records.food()).hasSize(14).first().satisfies(food -> assertThat(food.date()).isEqualTo(THU.minusDays(13)));
		assertThat(records.activities()).hasSize(28)
			.first()
			.satisfies(activity -> assertThat(activity.start().toLocalDate()).isEqualTo(THU.minusDays(27)));
		assertThat(records.weighIns()).hasSize(28)
			.first()
			.satisfies(weighed -> assertThat(weighed.date()).isEqualTo(THU.minusDays(27)));
		assertThat(records.sources()).containsExactly(new BuiltFrom("goals", 0, 1), new BuiltFrom("habits", 0, 1),
				new BuiltFrom("weighIns", 28, 28), new BuiltFrom("nights", 14, 14), new BuiltFrom("activities", 28, 28),
				new BuiltFrom("food", 14, 14), new BuiltFrom("dayTypes", 0, 7), new BuiltFrom("fastingWindows", 0, 1),
				new BuiltFrom("rules", 0, 2), new BuiltFrom("confirmed", 0, 2));
	}

	@Test
	void theDayIsThatOfTheProfileZone() {
		everything();
		this.world.now = World.at(THU, "00:30");

		assertThat(World.at(THU, "00:30").atZone(ZoneOffset.UTC).toLocalDate()).isEqualTo(WED);
		assertThat(this.reader.read().block().today()).isEqualTo(THU);
	}

	@Test
	void aKindWithoutRecordsIsNamedWith0() {
		PlanRecords records = this.reader.read().block();

		assertThat(records.sources()).filteredOn(source -> source.number() == 0)
			.extracting(BuiltFrom::kind)
			.containsExactly("goals", "habits", "weighIns", "nights", "activities", "food", "rules", "confirmed");
		assertThat(records.text()).contains("Weigh-ins, last 28 days:\n- none\n");
	}

	@Test
	void eachGoalAndHabitGoesUnderItsOwnLabel() {
		goal("a-weight", "Lighter", "weight", null, 84, 78);
		goal("b-protein", "More protein", "protein", null, 100, 150);
		habit("sleep", "Seven hours", "sleep", null, 5);

		assertThat(this.reader.read().block().labels()).extractingFromEntries(Map.Entry::getKey,
				entry -> entry.getValue().aim().id())
			.containsExactly(tuple("g1", "a-weight"),
					tuple("g2", "b-protein"), tuple("h1", "sleep"));
	}

	@Test
	void onlyThatThereIsAHiddenGoalOrHabitIsTold() {
		assertThat(this.aims.aims().block()).isEqualTo(new Aims(List.of(), false));

		medicine("cet", "medication", "Cetirizine");
		goal("pills", "Hay fever under control", "plan", "cet", 5, 7);
		assertThat(this.aims.aims().block()).isEqualTo(new Aims(List.of(), true));
		assertThat(this.aims.results().block()).isEmpty();

		goal("weight", "Lighter", "weight", null, 84, 78);
		habit("sleep", "Seven hours", "sleep", null, 5);
		assertThat(this.aims.aims().block()).satisfies(aims -> {
			assertThat(aims.hidden()).isTrue();
			assertThat(aims.active()).extracting(Named::name).containsExactly("Lighter", "Seven hours");
		});
		assertThat(this.aims.results().block()).extracting(AimResult::aim)
			.containsExactly(new Aim(Aim.Kind.goal, "weight"), new Aim(Aim.Kind.habit, "sleep"));

		this.goals.end("pills", "pills-2", "stopped", OWNER).block();
		this.goals.end("weight", "weight-2", "finished", OWNER).block();
		this.habits.remove("sleep", "sleep-2", OWNER).block();
		assertThat(this.aims.aims().block()).satisfies(aims -> {
			assertThat(aims.hidden()).isFalse();
			assertThat(aims.active()).isEmpty();
			assertThat(aims.known()).extracting(Named::name).containsExactly("Lighter");
		});
	}

	private static final class NoErases implements SourceEraseStore {

		@Override
		public Flux<SourceErase> all() {
			return Flux.empty();
		}

		@Override
		public Mono<Void> save(SourceErase note) {
			return Mono.empty();
		}

	}

	/** Keeps records by id, read in the order they were saved. */
	private static class Kept<R> implements app.topend.api.goals.application.port.out.RecordStore<R>,
			app.topend.api.dependency.application.port.out.RecordStore<R> {

		final List<R> records = new ArrayList<>();

		private final Function<R, String> id;

		private final Function<R, String> of;

		private final Function<R, Instant> savedAt;

		Kept(Function<R, String> id, Function<R, String> of, Function<R, Instant> savedAt) {
			this.id = id;
			this.of = of;
			this.savedAt = savedAt;
		}

		@Override
		public Mono<Boolean> add(R record) {
			return Mono.fromSupplier(() -> this.records.add(record));
		}

		@Override
		public Mono<R> find(String id) {
			return all().filter(record -> this.id.apply(record).equals(id)).next();
		}

		@Override
		public Flux<R> of(String id) {
			return all().filter(record -> this.of.apply(record).equals(id));
		}

		@Override
		public Flux<R> ofTrack(String id) {
			return of(id);
		}

		@Override
		public Flux<R> all() {
			return Flux.defer(() -> Flux.fromIterable(
					this.records.stream().sorted(Comparator.comparing(this.savedAt).thenComparing(this.id)).toList()));
		}

	}

	private static final class CareInMemory extends Kept<PlanVersion> implements PlanStore {

		final MarksInMemory marks = new MarksInMemory();

		final UsesInMemory uses = new UsesInMemory();

		CareInMemory() {
			super(PlanVersion::id, PlanVersion::planId, PlanVersion::savedAt);
		}

		@Override
		public Flux<PlanVersion> ofPlan(String planId) {
			return of(planId);
		}

	}

	private static final class MarksInMemory extends Kept<Mark> implements MarkStore {

		MarksInMemory() {
			super(Mark::id, Mark::planId, Mark::savedAt);
		}

		@Override
		public Flux<Mark> between(LocalDate from, LocalDate to) {
			return all().filter(mark -> !mark.date().isBefore(from) && !mark.date().isAfter(to));
		}

	}

	private static final class UsesInMemory extends Kept<app.topend.api.care.domain.Use> implements UseStore {

		UsesInMemory() {
			super(app.topend.api.care.domain.Use::id, app.topend.api.care.domain.Use::useId,
					app.topend.api.care.domain.Use::savedAt);
		}

		@Override
		public Flux<app.topend.api.care.domain.Use> ofUse(String useId) {
			return of(useId);
		}

	}

}
