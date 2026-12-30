package app.topend.api.goals.adapter.out.mongo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.DataService;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.in.EraseUseCase.Erased;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Live;
import app.topend.api.device.Refused;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.Listed;
import app.topend.api.nutrition.adapter.out.mongo.MongoWeighInStore;
import app.topend.api.nutrition.domain.weight.WeighIn;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** What goals save in a real database, and that export, erase and undo reach all of it (R151). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoGoalStore.class, MongoHabitStore.class, MongoNumberStore.class,
		MongoTickStore.class, MongoSessionStore.class, MongoOrderStore.class, MongoWeighInStore.class })
class MongoGoalRecordsTest {

	static final String OWNER = "owner-sub";

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final Map<String, Long> SAVED = Map.of("goalVersions", 5L, "goalNumbers", 1L, "goalOrders", 2L,
			"habitVersions", 2L, "habitTicks", 2L, "habitSessions", 1L);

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
	MongoWeighInStore weighIns;

	@Autowired
	List<Records> stores;

	@Autowired
	ReactiveMongoTemplate mongo;

	GoalsService goals;

	HabitsService habits;

	EraseService erases;

	@BeforeEach
	void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.flatMap(this.mongo::dropCollection)
			.blockLast();
		OwnerZone zone = () -> Mono.just(ZoneId.of("Europe/Berlin"));
		Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
		this.goals = new GoalsService(this.goalStore, this.numbers, this.orders, zone, clock);
		this.habits = new HabitsService(this.habitStore, this.ticks, this.sessions, this.orders, zone, clock);
		this.erases = new EraseService(this.stores, List.of(), new MongoEraseLedger(this.mongo),
				new MongoErasedRecords(this.mongo), new MarkerBackupEraser(""),
				Clock.fixed(NOW.plusSeconds(60), ZoneOffset.UTC), Duration.ofSeconds(20));
		saveThroughEveryUseCase();
	}

	private void saveThroughEveryUseCase() {
		this.goals.create("bench", "bench-1", bench("Bench press"), OWNER).block();
		this.goals.create("squat", "squat-1", bench("Squat"), OWNER).block();
		this.goals.create("old", "old-1", bench("Old"), OWNER).block();
		this.goals.end("old", "old-2", "stopped", OWNER).block();
		this.goals.remove("old", "old-3", OWNER).block();
		this.goals.order(List.of("squat", "bench"), OWNER).block();
		this.goals.number("bench", entry("n-1", null, 82.5, null, null), OWNER).block();
		this.habits
			.create("read", "read-1", new HabitDraft("tick", null, null, null, "Read", null, null, null, null, 5.0),
					OWNER)
			.block();
		this.habits
			.create("yoga", "yoga-1", new HabitDraft("training", "yoga", "sessions", null, null, null, "week", "least",
					3.0, null), OWNER)
			.block();
		this.habits.order(List.of("yoga", "read"), OWNER).block();
		this.habits.tick("read", entry("t-1", null, null, null, null), OWNER).block();
		this.habits.tick("read", entry("t-2", "t-1", null, null, true), OWNER).block();
		this.habits.session("yoga", entry("s-1", null, null, 45.0, null), OWNER).block();
		this.weighIns.add(new WeighIn("w-1", null, TODAY, 80.0, null, false, NOW, OWNER, NOW)).block();
	}

	private static GoalDraft bench(String name) {
		return new GoalDraft("typed", null, null, null, "kg", name, "reach", 80.0, 95.0, TODAY.plusDays(90), null);
	}

	private static EntryDraft entry(String id, String after, Double value, Double minutes, Boolean removed) {
		return new EntryDraft(id, after, null, TODAY, value, minutes, null, removed, 0L);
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

	@Test
	void anEraseEmptiesGoalsAloneAndItsUndoBringsThemBack() {
		Map<String, List<Document>> before = live();

		Erased erased = this.erases.erase(Part.goals, OWNER).block();

		assertThat(erased.counts()).isEqualTo(SAVED);
		assertThat(live()).allSatisfy((kind, left) -> assertThat(left).as(kind)
			.hasSize(kind.equals("weighIns") ? 1 : 0));
		assertThat(this.goals.goals().block().active()).isEmpty();
		assertThatThrownBy(
				() -> this.goals.number("bench", entry("n-2", null, 85.0, null, null), OWNER).block())
			.isInstanceOfSatisfying(Refused.class, refused -> assertThat(refused.code()).isEqualTo(Refused.GONE));

		assertThat(this.erases.undo(erased.erase().id()).block()).isEqualTo(EraseUseCase.Progress.done);
		assertThat(live()).isEqualTo(before);
		assertThat(this.goals.goals().block().active()).extracting(Listed::id).containsExactly("squat", "bench");
		assertThat(this.habits.habits().block().active()).extracting(Listed::id).containsExactly("yoga", "read");
	}

	@Test
	void whatWasAddedSinceAnEraseIsNamed() {
		this.erases.erase(Part.goals, OWNER).block();
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.NOTHING);

		this.goals.create("new", "new-1", bench("Deadlift"), OWNER).block();
		this.habits
			.create("walk", "walk-1", new HabitDraft("training", "any", "minutes", null, null, null, "week", "least",
					90.0, null), OWNER)
			.block();

		assertThat(this.erases.open().single().block().added())
			.isEqualTo(Live.ofGoals(List.of("Deadlift")).and(Live.ofHabits(List.of("Any training"))));
	}

	@Test
	void theExportHoldsEveryRecordRemovedOnesToo() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		JsonMapper json = JsonMapper.builder().build();
		new DataService(this.stores, json).export(out);

		Map<String, Long> exported = new TreeMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				String text = new String(zip.readAllBytes());
				exported.put(entry.getName().replace(".json", ""), (long) json.readTree(text).size());
				if (entry.getName().equals("goalVersions.json")) {
					assertThat(text).contains("\"old-3\"", "\"removal\"", "\"typed\"");
				}
			}
		}
		assertThat(exported).containsAllEntriesOf(SAVED).containsEntry("weighIns", 1L);
	}

}
