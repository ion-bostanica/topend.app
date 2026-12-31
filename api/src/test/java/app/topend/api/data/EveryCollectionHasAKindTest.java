package app.topend.api.data;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Kind;
import app.topend.api.dependency.adapter.out.profile.DependencyOwnerZone;
import app.topend.api.dependency.application.DependencyService;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.UseDraft;
import app.topend.api.goals.adapter.out.profile.GoalsOwnerZone;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.ConsumptionService;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.WeighInsService;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.nutrition.domain.weight.WeighInDraft;
import app.topend.api.wearable.adapter.in.erase.SyncEraseSteps;
import app.topend.api.wearable.adapter.in.nutrition.RecordedTraining;
import app.topend.api.wearable.adapter.out.mongo.MongoSyncStateStore;
import app.topend.api.wearable.application.SyncControl;
import app.topend.api.wearable.application.SyncGate;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchReading;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.ComponentScan.Filter;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * A collection that belongs to no kind would stay behind after an erase and miss in the export. The
 * stores are found by scanning the app, as in production; a new feature saves its records here too.
 */
@DataMongoTest(includeFilters = @Filter(type = FilterType.ASSIGNABLE_TYPE, classes = Records.class))
@Import({ MongoContainerConfig.class, ConsumptionService.class, TargetsService.class, SavedBodyWeight.class,
		WeighInsService.class, RecordedTraining.class, MongoSyncStateStore.class, SyncGate.class, SyncControl.class,
		WatchRecords.class, SyncEraseSteps.class, GoalsService.class, HabitsService.class, GoalsOwnerZone.class,
		DependencyService.class, DependencyOwnerZone.class })
class EveryCollectionHasAKindTest {

	static final String OWNER = "owner-sub";

	/** Collections of the data module itself, which hold no kind of their own. */
	static final Set<String> OF_DATA = Set.of(MongoEraseLedger.COLLECTION);

	/** Holds the Garmin key, which no export may reach; an erase of everything deletes it by its own step. */
	static final String WITHOUT_KIND = MongoSyncStateStore.COLLECTION;

	@Autowired
	List<Records> stores;

	@Autowired
	ConsumptionService meals;

	@Autowired
	TargetsService targets;

	@Autowired
	WeighInsService weighIns;

	@Autowired
	GoalsService goals;

	@Autowired
	HabitsService habits;

	@Autowired
	DependencyService dependency;

	@Autowired
	SyncGate gate;

	@Autowired
	SyncControl sync;

	@Autowired
	WatchRecords watch;

	@Autowired
	SyncEraseSteps syncSteps;

	@Autowired
	ReactiveMongoTemplate mongo;

	@MockitoBean
	VisionExtractionPort extraction;

	@Test
	void everyCollectionBelongsToExactlyOneKindAndItsRecordsTellWhenTheyWereSaved() {
		saveThroughEveryUseCase();

		assertThat(collections()).contains("meals", "meal_versions", "proposals", "photos", "profile_versions",
				"target_settings", "weigh_ins", "wearable_days", "wearable_activities", "goal_versions", "goal_orders",
				"goal_numbers", "habit_versions", "habit_ticks", "habit_sessions", "track_versions",
				"track_uses", WITHOUT_KIND);
		everyCollectionHasOneKind();
		EraseService erases = new EraseService(this.stores, List.of(this.syncSteps),
				new MongoEraseLedger(this.mongo), new MongoErasedRecords(this.mongo), new MarkerBackupEraser(""));
		String erase = erases.erase(Part.all, OWNER).block().erase().id();
		assertThat(this.stores).allSatisfy(
				store -> assertThat(store.live().block()).as(store.toString()).isEqualTo(Records.Live.NOTHING));
		assertThat(collections()).contains("erases", "erased_meals");
		everyCollectionHasOneKind();
		assertThat(erases.undo(erase).block()).isEqualTo(EraseUseCase.Progress.done);
		for (Kind kind : kinds()) {
			for (Document saved : this.mongo.findAll(Document.class, kind.collection()).toIterable()) {
				assertThat(kind.savedAt()).as("saved time of " + kind.collection())
					.anySatisfy(field -> assertThat(saved.get(field)).isInstanceOf(java.util.Date.class));
			}
		}

		this.mongo.createCollection("forgotten").block();
		try {
			assertThatThrownBy(this::everyCollectionHasOneKind).isInstanceOf(AssertionError.class)
				.hasMessageContaining("forgotten");
		}
		finally {
			this.mongo.dropCollection("forgotten").block();
		}
	}

	private void everyCollectionHasOneKind() {
		List<String> owned = kinds().stream().map(Kind::collection).toList();
		assertThat(owned).doesNotHaveDuplicates();
		assertThat(OF_DATA).as("collections of the data module").doesNotContainAnyElementsOf(owned);
		assertThat(owned).doesNotContain(WITHOUT_KIND);
		assertThat(collections()).filteredOn(name -> !OF_DATA.contains(name) && !name.equals(WITHOUT_KIND))
			.map(name -> name.startsWith(MongoErasedRecords.PREFIX) ? name.substring(MongoErasedRecords.PREFIX.length())
					: name)
			.as("collections without a kind")
			.allSatisfy(name -> assertThat(owned).contains(name));
	}

	private List<Kind> kinds() {
		return this.stores.stream().flatMap(store -> store.kinds().stream()).toList();
	}

	private List<String> collections() {
		return this.mongo.getCollectionNames().filter(name -> !name.startsWith("system.")).collectList().block();
	}

	private void saveThroughEveryUseCase() {
		List<ConsumptionProposal.Item> rice = List.of(new ConsumptionProposal.Item("rice", 1L, 200, "g", false, 260,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(1, 0, 0, 0),
						new ConsumptionProposal.Carbs(40, 0, 1, 39), 5),
				List.of(), 0.9));
		VisionExtractionPort.Extraction found = new VisionExtractionPort.Extraction(null, "model", 1);
		BDDMockito.given(this.extraction.provider()).willReturn("anthropic");
		BDDMockito.given(this.extraction.extract(BDDMockito.any(), BDDMockito.any())).willReturn(Mono.just(found));
		BDDMockito.given(this.extraction.extractFromText(BDDMockito.any())).willReturn(Mono.just(found));

		MealProposal photo = this.meals.proposeFromPhoto(new byte[] { 1, 2, 3 }, "image/jpeg", Instant.now(), OWNER)
			.block();
		Meal meal = this.meals.confirm(photo.id(), null, rice, OWNER).block();
		this.meals.correct(meal.id(), null, rice, OWNER).block();
		this.meals.delete(meal.id(), OWNER).block();
		MealProposal rejected = this.meals.proposeFromText("rice", OWNER).block();
		this.meals.reject(rejected.id()).block();
		MealProposal typed = this.meals.proposeFromText("rice", OWNER).block();
		this.meals.confirm(typed.id(), null, rice, OWNER).block();
		this.targets
			.saveProfile(new TargetsUseCase.ProfileInput(180.0, LocalDate.of(1996, 12, 1), Profile.Sex.male, 80.0,
					null, "UTC"), OWNER)
			.block();
		this.targets
			.saveSettings(new TargetSettings.Change(1.3, null, null, null, null, null, null, null), OWNER)
			.block();
		LocalDate yesterday = LocalDate.now(ZoneOffset.UTC).minusDays(1);
		this.weighIns.save(new WeighInDraft("w-1", null, yesterday, 79.0, null, 0L, null, null), OWNER).block();
		this.weighIns.remove(yesterday, "w-2", OWNER).block();
		saveGoalsAndHabits(yesterday);
		saveTrack();
		LocalDate day = LocalDate.of(2026, 12, 27);
		Instant start = Instant.parse("2026-12-27T08:00:00Z");
		this.sync.connect(new WatchKey("key"), day.plusYears(1), day).block();
		this.watch
			.save(this.gate.pass().block(), new WatchRecords.Piece(day, day, day,
					new WatchReading(List.of(new WatchDay(day, null, null, null, null, 52)),
							List.of(new Activity("1", "running", start, LocalDateTime.of(2026, 12, 27, 9, 0), 60L, null,
									null, null, null, null, null, null, null, null)),
							Set.of(), Set.of(day))))
			.block();
	}

	private void saveGoalsAndHabits(LocalDate yesterday) {
		this.goals
			.create("g", "g-1", new GoalDraft("typed", null, null, null, "kg", "Bench press", "reach", 80.0, 95.0,
					yesterday.plusDays(90), null), OWNER)
			.block();
		this.goals.order(List.of("g"), OWNER).block();
		this.goals.number("g", new EntryDraft("n-1", null, null, yesterday, 82.5, null, null, null, 0L), OWNER).block();
		this.habits
			.create("h", "h-1", new HabitDraft("tick", null, null, null, "Read", null, null, null, null, 5.0), OWNER)
			.block();
		this.habits.tick("h", new EntryDraft("t-1", null, null, yesterday, null, null, null, null, 0L), OWNER).block();
		this.habits
			.create("y", "y-1", new HabitDraft("training", "yoga", "sessions", null, null, null, "week", "least", 3.0,
					null), OWNER)
			.block();
		this.habits.session("y", new EntryDraft("s-1", null, null, yesterday, null, 45.0, null, null, 0L), OWNER)
			.block();
	}

	private void saveTrack() {
		this.dependency
			.create("a", "a-1", new TrackDraft("stop", "Cigarettes", null, null, null, null, null), OWNER)
			.block();
		this.dependency.use("a", new UseDraft("a-u", null, null, 0L, Instant.now(), null, null), OWNER).block();
	}

}
