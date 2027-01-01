package app.topend.api.goals;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.stream.Stream;

import app.topend.api.MongoContainerConfig;
import app.topend.api.care.adapter.out.mongo.MongoMarkStore;
import app.topend.api.care.adapter.out.profile.ProfileOwnerZone;
import app.topend.api.care.application.DaysService;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.MadeFor;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.goals.adapter.out.care.PlanValues;
import app.topend.api.goals.adapter.out.erase.SourceEraseSteps;
import app.topend.api.goals.adapter.out.mongo.MongoGoalStore;
import app.topend.api.goals.adapter.out.mongo.MongoHabitStore;
import app.topend.api.goals.adapter.out.mongo.MongoNumberStore;
import app.topend.api.goals.adapter.out.mongo.MongoOrderStore;
import app.topend.api.goals.adapter.out.mongo.MongoSessionStore;
import app.topend.api.goals.adapter.out.mongo.MongoTickStore;
import app.topend.api.goals.adapter.out.nutrition.MealValues;
import app.topend.api.goals.adapter.out.nutrition.WeighInValues;
import app.topend.api.goals.adapter.out.profile.GoalsOwnerZone;
import app.topend.api.goals.adapter.out.wearable.WatchValues;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.Sources;
import app.topend.api.goals.application.StandingsService;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.PlanSeen;
import app.topend.api.goals.domain.SourceErase;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.nutrition.adapter.out.mongo.MongoWeighInStore;
import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.ConsumptionService;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.WeighInsService;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.weight.WeighIn;
import app.topend.api.planning.adapter.in.nutrition.PlannedDayTypes;
import app.topend.api.wearable.adapter.in.nutrition.RecordedTraining;
import app.topend.api.wearable.adapter.out.mongo.MongoActivityStore;
import app.topend.api.wearable.adapter.out.mongo.MongoSyncStateStore;
import app.topend.api.wearable.adapter.out.mongo.MongoWatchDayStore;
import app.topend.api.wearable.adapter.out.profile.WatchOwnerZone;
import app.topend.api.wearable.application.SyncControl;
import app.topend.api.wearable.application.SyncGate;
import app.topend.api.wearable.application.SyncRun;
import app.topend.api.wearable.application.SyncService;
import app.topend.api.wearable.application.WatchDaysService;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.WatchDay;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.ComponentScan.Filter;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** Goals and habits over three years of records in a real database, and through an erase of a source. */
@DataMongoTest(includeFilters = @Filter(type = FilterType.ASSIGNABLE_TYPE, classes = Records.class))
@Import({ MongoContainerConfig.class, ConsumptionService.class, TargetsService.class, SavedBodyWeight.class,
		WeighInsService.class, RecordedTraining.class, MongoSyncStateStore.class, SyncGate.class, SyncControl.class,
		SyncRun.class, SyncService.class, WatchRecords.class, WatchDaysService.class, WatchOwnerZone.class,
		ProfileOwnerZone.class, DaysService.class, PlansService.class, GoalsOwnerZone.class, GoalsService.class,
		HabitsService.class, StandingsService.class, Sources.class, WeighInValues.class, MealValues.class,
		WatchValues.class, PlanValues.class, SourceEraseSteps.class, PlannedDayTypes.class })
class GoalsOverRecordsTest {

	static final String OWNER = "owner-sub";

	static final LocalDate TODAY = LocalDate.now(ZoneOffset.UTC);

	static final LocalDate FIRST = TODAY.minusYears(3);

	@Autowired
	List<Records> stores;

	@Autowired
	List<EraseSteps> steps;

	@Autowired
	StandingsService standings;

	@Autowired
	TargetsService targets;

	@Autowired
	PlansService plans;

	@Autowired
	MongoGoalStore goalStore;

	@Autowired
	MongoHabitStore habitStore;

	@Autowired
	MongoNumberStore numbers;

	@Autowired
	MongoTickStore ticks;

	@Autowired
	MongoSessionStore sessions;

	@Autowired
	MongoOrderStore orders;

	@Autowired
	MongoWatchDayStore days;

	@Autowired
	MongoActivityStore activities;

	@Autowired
	MongoMarkStore marks;

	@Autowired
	MongoWeighInStore weighIns;

	@Autowired
	ReactiveMongoTemplate mongo;

	@MockitoBean
	VisionExtractionPort extraction;

	@MockitoBean
	WatchSource source;

	@BeforeEach
	void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.flatMap(this.mongo::dropCollection)
			.blockLast();
		this.targets
			.saveProfile(new TargetsUseCase.ProfileInput(180.0, LocalDate.of(1996, 12, 1), Profile.Sex.male, 80.0, null,
					"UTC"), OWNER)
			.block();
	}

	private static ConsumptionProposal.Item item(String name) {
		return new ConsumptionProposal.Item(name, 1L, 200, "g", false, 400, new ConsumptionProposal.Macros(
				new ConsumptionProposal.Fat(12, 4, 0, 8), new ConsumptionProposal.Carbs(40, 5, 1, 34), 22), List.of(), 0.9);
	}

	private static Stream<LocalDate> since(LocalDate first) {
		return first.datesUntil(TODAY.plusDays(1));
	}

	private void saveRecords(LocalDate first) {
		Instant now = Instant.now().truncatedTo(ChronoUnit.MILLIS);
		this.mongo.insert(since(first)
			.flatMap(day -> Stream.of(8, 13, 19)
				.map(hour -> new Meal(day + "-" + hour, "p-" + day + hour, null, OWNER,
						day.atTime(hour, 0).toInstant(ZoneOffset.UTC), 1, List.of(item("rice"), item("beans")), new Meal.Totals(800, 45, 80, 25), null,
						now, null, false)))
			.toList(), "meals").blockLast();
		since(first)
			.forEach(day -> this.weighIns.add(new WeighIn("w-" + day, null, day, 80.0, null, false, now, OWNER, now)).block());
		this.days.save(since(first)
			.map(day -> new SavedDay(new WatchDay(day, new Night(day.minusDays(1).atTime(23, 0).toInstant(ZoneOffset.UTC),
					day.atTime(7, 0).toInstant(ZoneOffset.UTC), 60, 300, 90, 10, null, 80), 0, new Hrv(50, null, null, null), null,
					52), true, day.isBefore(TODAY), now, true))
			.toList()).block();
		this.activities.save(since(first)
			.map(day -> new SavedActivity(new Activity("a-" + day, "yoga", day.atTime(18, 0).toInstant(ZoneOffset.UTC),
					day.atTime(18, 0), 1800L, null, 300, 50, null, null, 40.0, null, null, null), now))
			.toList()).block();
		this.plans
			.create("cr", "cr-1", new PlanDraft(first, "supplement", "Creatine", null, null, "g",
					List.of(new PlanDraft.DoseDraft(first, 5.0)), "daily", null, null,
					List.of(new PlanDraft.SlotDraft("morning", null)), null, null), OWNER)
			.block();
		since(first)
			.forEach(day -> this.marks.add(new Mark("k-" + day, null, "cr", "cr-1", day, DayPart.morning, MarkState.done,
					List.of(), new MadeFor(Kind.supplement, "Creatine", 5.0, "g", 1, null, null, List.of()), now, OWNER, now))
				.block());
	}

	/** One goal and one habit on each source, made on {@code day}. */
	private void saveGoalsAndHabits(LocalDate day) {
		OwnerZone zone = () -> Mono.just(ZoneOffset.UTC);
		Clock clock = Clock.fixed(day.atTime(12, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC);
		GoalsService goals = new GoalsService(this.goalStore, this.numbers, this.orders, zone, clock);
		HabitsService habits = new HabitsService(this.habitStore, this.ticks, this.sessions, this.orders, zone, clock);
		for (String measure : List.of("weight", "energyBalance", "protein", "sleep", "plan")) {
			String plan = measure.equals("plan") ? "cr" : null;
			goals
				.create("g-" + measure, "g-" + measure, new GoalDraft(measure, null, null, plan, null, null, "reach", 1.0,
						2.0, TODAY.plusDays(60), null), OWNER)
				.block();
			habits
				.create("h-" + measure, "h-" + measure, new HabitDraft(measure, null, null, plan, null, null, "days", "least",
						measure.equals("energyBalance") ? -5000.0 : 1.0, 5.0), OWNER)
				.block();
		}
	}

	@Test
	void threeYearsOfRecordsAnswerWithinASecond() {
		saveRecords(FIRST.minusDays(42));
		saveGoalsAndHabits(FIRST);
		this.standings.overview().block();

		long start = System.nanoTime();
		StandingsUseCase.Overview overview = this.standings.overview().block();
		Duration took = Duration.ofNanos(System.nanoTime() - start);

		assertThat(overview.goals()).hasSize(5).allSatisfy(goal -> assertThat(goal.standing().now()).isNotNull());
		assertThat(overview.habits()).hasSize(5)
			.allSatisfy(habit -> assertThat(habit.result().streak()).as(habit.habit().id()).isGreaterThan(150));
		assertThat(took).isLessThan(Duration.ofSeconds(1));
	}

	@Test
	void anEraseOfMealsIsNamedAndItsUndoBringsTheResultBack() {
		saveRecords(TODAY.minusDays(10));
		saveGoalsAndHabits(TODAY);
		StandingsUseCase.GoalEvidence before = this.standings.goal("g-protein").block();
		EraseService erases = new EraseService(this.stores, this.steps, new MongoEraseLedger(this.mongo),
				new MongoErasedRecords(this.mongo), new MarkerBackupEraser(""));

		String erase = erases.erase(Part.meals, OWNER).block().erase().id();
		assertThat(this.standings.goal("g-protein").block().goal().standing().stop()).isEqualTo(StopReason.erased);
		assertThat(this.standings.goal("g-weight").block().goal().standing().stop()).isNull();

		erases.undo(erase).block();
		assertThat(this.standings.goal("g-protein").block()).isEqualTo(before);
		assertThat(this.mongo.findAll(SourceErase.class, "goal_source_erases").collectList().block())
			.singleElement()
			.satisfies(note -> assertThat(note.undone()).isNotNull());
	}

	@Test
	void theFormOffersTheKindsSeenAndThePlans() {
		saveRecords(TODAY.minusDays(3));

		StandingsUseCase.Choices choices = this.standings.choices().block();

		assertThat(choices.kinds()).containsExactly("yoga");
		assertThat(choices.plans()).extracting(PlanSeen::name).containsExactly("Creatine");
	}

}
