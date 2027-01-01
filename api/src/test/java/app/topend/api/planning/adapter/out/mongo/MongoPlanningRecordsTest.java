package app.topend.api.planning.adapter.out.mongo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.MongoContainerConfig;
import app.topend.api.care.adapter.out.mongo.MongoPlanStore;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.DataService;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase.Erased;
import app.topend.api.data.application.port.in.EraseUseCase.Progress;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Live;
import app.topend.api.planning.World;
import app.topend.api.planning.adapter.in.nutrition.PlannedDayTypes;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.domain.PlanKind;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import tools.jackson.databind.json.JsonMapper;

import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.OWNER;
import static app.topend.api.planning.World.SUN;
import static app.topend.api.planning.World.WED;
import static app.topend.api.planning.World.at;
import static app.topend.api.planning.World.days;
import static org.assertj.core.api.Assertions.assertThat;

/** What planning saves in a real database, and that export, erase and undo reach all of it (R185). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoPlanRuleStore.class, MongoPlanRuleOrderStore.class,
		MongoPlanRequestStore.class, MongoTrainingPlanStore.class, MongoPlanStore.class })
class MongoPlanningRecordsTest {

	static final Map<String, Long> SAVED = Map.of("planRules", 4L, "planRuleOrder", 1L, "planRequests", 1L,
			"trainingPlanVersions", 5L);

	@Autowired
	MongoPlanRuleStore rules;

	@Autowired
	MongoPlanRuleOrderStore orders;

	@Autowired
	MongoPlanRequestStore requests;

	@Autowired
	MongoTrainingPlanStore plans;

	@Autowired
	List<Records> stores;

	@Autowired
	ReactiveMongoTemplate mongo;

	World world;

	EraseService erases;

	@BeforeEach
	void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.flatMap(this.mongo::dropCollection)
			.blockLast();
		this.world = new World(this.rules, this.orders, this.requests, this.plans);
		this.world.rule("a", World.NO_TWO_HARD);
		this.world.rule("b", new RuleDraft("most", null, null, 5, null, null, null));
		this.world.rules.change("b", "b-2", "b-1", new RuleDraft("most", null, null, 4, null, null, null), OWNER)
			.block();
		this.world.rules.remove("a", "a-2", "a-1", OWNER).block();
		this.world.rules.order(List.of("b"), OWNER).block();
		this.world.ask("asked", PlanKind.week, MON, SUN);
		this.world.confirm("week", PlanKind.week, days(MON, "HRERERR"));
		this.world.now = at(WED, "10:00");
		this.world.confirm("day", PlanKind.day, days(WED, "R"));
		this.world.save("week", "week-3", "remove", null).block();
		this.mongo.insert(new Document("_id", "vitamin").append("savedAt", Date.from(at(MON, "08:00"))),
				"plan_versions")
			.block();
		this.erases = new EraseService(this.stores, List.of(), new MongoEraseLedger(this.mongo),
				new MongoErasedRecords(this.mongo), new MarkerBackupEraser(""),
				Clock.fixed(at(WED, "11:00"), ZoneOffset.UTC), Duration.ofSeconds(20));
	}

	private Map<String, List<Document>> live() {
		return this.stores.stream()
			.flatMap(store -> store.kinds().stream())
			.collect(Collectors.toMap(Records.Kind::name,
					kind -> this.mongo.findAll(Document.class, kind.collection())
						.sort((one, other) -> one.getString("_id").compareTo(other.getString("_id")))
						.collectList()
						.block()));
	}

	private Map<LocalDate, ?> planned() {
		return new PlannedDayTypes(this.plans).plannedBetween(MON, SUN).block();
	}

	@Test
	void anErasePutsEveryDayBackToTheSettingsAndItsUndoBringsAllBack() {
		Map<String, List<Document>> before = live();
		assertThat(planned()).hasSize(2);

		Erased erased = this.erases.erase(Part.plans, OWNER).block();

		assertThat(erased.counts()).isEqualTo(SAVED);
		assertThat(planned()).as("past days too").isEmpty();
		assertThat(live()).allSatisfy(
				(kind, left) -> assertThat(left).as(kind).hasSize(kind.equals("planVersions") ? 1 : 0));

		assertThat(this.erases.undo(erased.erase().id()).block()).isEqualTo(Progress.done);
		assertThat(live()).isEqualTo(before);
		assertThat(planned()).hasSize(2);
	}

	@Test
	void anEraseOfEverythingHoldsTheFourCollections() {
		assertThat(this.erases.erase(Part.all, OWNER).block().counts()).containsAllEntriesOf(SAVED)
			.containsEntry("planVersions", 1L);
	}

	@Test
	void whatWasAddedSinceAnEraseIsCounted() {
		this.erases.erase(Part.plans, OWNER).block();
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.NOTHING);

		this.world.rule("c", World.NO_NIGHTS);
		this.world.confirm("next", PlanKind.week, days(WED, "ERERR"));
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.ofRulesAndPlans(2));
	}

	@Test
	void theDayTypesOfARangeAreThoseOfTheWholeHistory() {
		assertThat(new PlannedDayTypes(this.plans).plannedBetween(MON, MON).block()).hasSize(1);
		assertThat(new PlannedDayTypes(this.plans).plannedBetween(WED, SUN).block()).isEmpty();
	}

	@Test
	void theExportHoldsEveryVersion() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		JsonMapper json = JsonMapper.builder().build();
		new DataService(this.stores, json).export(out);

		Map<String, Long> exported = new TreeMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				String text = new String(zip.readAllBytes());
				exported.put(entry.getName().replace(".json", ""), (long) json.readTree(text).size());
				if (entry.getName().equals("trainingPlanVersions.json")) {
					assertThat(text).contains("\"week-1\"", "\"week-2\"", "\"week-3\"", "\"remove\"", "\"ai\"", "\"typed\"",
							"At most 4 sessions a week");
				}
			}
		}
		assertThat(exported).containsAllEntriesOf(SAVED);
	}

}
