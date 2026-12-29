package app.topend.api.wearable.adapter.out.mongo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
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
import app.topend.api.data.application.port.out.Records;
import app.topend.api.wearable.WatchRecordsScenarios;
import app.topend.api.wearable.adapter.in.erase.SyncEraseSteps;
import app.topend.api.wearable.application.SyncGate.Pass;
import app.topend.api.wearable.application.WatchRecords.Piece;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.application.port.out.WatchSource.Levels;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The same rules in a real database, with the erase, the undo and the export over it (AE3, AE4). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoWatchDayStore.class, MongoActivityStore.class, MongoSyncStateStore.class,
		MongoEraseLedger.class, MongoErasedRecords.class })
@ExtendWith(OutputCaptureExtension.class)
class MongoWatchRecordsTest extends WatchRecordsScenarios {

	@Autowired
	MongoWatchDayStore days;

	@Autowired
	MongoActivityStore activities;

	@Autowired
	MongoSyncStateStore state;

	@Autowired
	List<Records> stores;

	@Autowired
	MongoEraseLedger ledger;

	@Autowired
	MongoErasedRecords erased;

	@Autowired
	ReactiveMongoTemplate mongo;

	private EraseService erases;

	@Override
	protected WatchDayStore dayStore() {
		return this.days;
	}

	@Override
	protected ActivityStore activityStore() {
		return this.activities;
	}

	@Override
	protected SyncStateStore stateStore() {
		return this.state;
	}

	@Override
	protected Map<String, LocalDate> activityDays() {
		return this.mongo.findAll(Document.class, MongoActivityStore.ACTIVITIES)
			.collect(Collectors.toMap((Document found) -> found.getString("_id"),
					(Document found) -> LocalDate.parse(found.getString("day"))))
			.block();
	}

	@BeforeEach
	void emptyButConnected() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.concatMap(name -> this.mongo.remove(new Query(), name))
			.blockLast();
		this.sync.connect(KEY, LAST_DAY, BEFORE).block();
		this.erases = new EraseService(this.stores, List.of(new SyncEraseSteps(this.sync)), this.ledger, this.erased,
				new MarkerBackupEraser(""), this.clock, Duration.ofSeconds(20));
	}

	private Map<String, String> export() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		new DataService(this.stores, JsonMapper.builder().build()).export(out);
		Map<String, String> files = new LinkedHashMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				files.put(entry.getName(), new String(zip.readAllBytes(), StandardCharsets.UTF_8));
			}
		}
		return files;
	}

	private String erase(Part part) {
		this.now = this.now.plusSeconds(60);
		EraseUseCase.Erased done = this.erases.erase(part, "owner-sub").block();
		assertThat(done.progress()).isEqualTo(EraseUseCase.Progress.done);
		assertThat(done.counts()).isEqualTo(Map.of("watchDays", 3L, "activities", 2L));
		this.now = this.now.plusSeconds(60);
		return done.erase().id();
	}

	private long liveDays() {
		return this.days.live().block().days();
	}

	@Test
	void anEraseOfSleepAndTrainingStopsTheSyncAndKeepsTheKey() {
		saveThreeDays();
		assertThat(liveDays()).as("a day with a night and an activity counts once").isEqualTo(3);
		Pass running = this.gate.pass().block();
		erase(Part.sleep);

		assertThat(liveDays()).isZero();
		assertThat(activityDays()).isEmpty();
		assertThat(this.state.key().block()).isEqualTo(KEY);
		assertThat(this.sync.state().block().stoppedBy()).isEqualTo(StoppedBy.erase);
		assertThat(this.records
			.save(running, new Piece(TODAY, TODAY, TODAY, reading(List.of(day(TODAY, 80)), List.of())))
			.block()).isFalse();
		assertThat(liveDays()).isZero();
	}

	@Test
	void anUndoOfEverythingBringsDaysAndActivitiesBackAndNoKey() {
		saveThreeDays();
		String id = erase(Part.all);
		assertThat(this.state.key().blockOptional()).isEmpty();

		assertThat(this.erases.undo(id).block()).isEqualTo(EraseUseCase.Progress.done);

		assertThat(liveDays()).isEqualTo(3);
		assertThat(saved(YESTERDAY).day()).isEqualTo(day(YESTERDAY, 75));
		assertThat(saved(YESTERDAY).complete()).isTrue();
		assertThat(activityDays()).hasSize(2);
		SyncState after = this.sync.state().block();
		assertThat(after.connected()).isFalse();
		assertThat(after.stoppedBy()).isEqualTo(StoppedBy.erase);
	}

	@Test
	void aDayFetchedSinceTheEraseKeepsItsNewerValuesAndIsComparedAgain() {
		saveThreeDays();
		String id = erase(Part.sleep);
		this.sync.start(YESTERDAY).block();
		save(YESTERDAY, TODAY, reading(List.of(day(YESTERDAY, 99), day(TODAY, 98)), List.of()));
		assertThat(this.records.incomplete().collectList().block()).containsExactly(TODAY);

		assertThat(this.erases.undo(id).block()).isEqualTo(EraseUseCase.Progress.done);

		assertThat(saved(YESTERDAY).day()).isEqualTo(day(YESTERDAY, 99));
		assertThat(saved(BEFORE).day()).isEqualTo(day(BEFORE, 70));
		assertThat(this.records.incomplete().collectList().block()).containsExactly(TODAY, YESTERDAY);
	}

	@Test
	void theExportHoldsDaysAndActivitiesAndTheKeyIsNowhereInIt() throws IOException {
		saveThreeDays();
		this.records
			.addBattery(this.gate.pass().block(), BEFORE, TODAY, new Levels(Map.of(), Set.of(BEFORE), null))
			.block();
		assertThat(saved(BEFORE).batteryAsked()).isTrue();

		Map<String, String> files = export();

		assertThat(files).containsOnlyKeys("watchDays.json", "activities.json");
		assertThat(files.values()).noneMatch(file -> file.contains(KEY.value()));
		JsonNode day = JsonMapper.builder().build().readTree(files.get("watchDays.json")).get(0);
		assertThat(day.get("date").asString()).isEqualTo(BEFORE.toString());
		assertThat(day.get("source").asString()).isEqualTo("garmin");
		assertThat(day.has("batteryAsked")).as("for the sync only").isFalse();
		assertThat(day.get("night").get("score").asInt()).isEqualTo(70);
		assertThat(day.get("savedAt").asString()).isEqualTo(START.toString());
		JsonNode activity = JsonMapper.builder().build().readTree(files.get("activities.json")).get(0);
		assertThat(activity.get("id").asString()).isEqualTo("1");
		assertThat(activity.get("source").asString()).isEqualTo("garmin");
		assertThat(activity.get("localStart").asString()).isEqualTo(BEFORE + "T02:30");
	}

	@Test
	void noLogOfTheTemplateShowsTheKey(CapturedOutput output) {
		Logger template = (Logger) LoggerFactory.getLogger("org.springframework.data.mongodb");
		Level before = template.getLevel();
		template.setLevel(Level.DEBUG);
		try {
			this.sync.connect(KEY, LAST_DAY, BEFORE).block();
			saveThreeDays();
			this.sync.stopForErase(true).block();
		}
		finally {
			template.setLevel(before);
		}

		assertThat(output.getAll()).contains(MongoWatchDayStore.DAYS).doesNotContain(KEY.value());
	}

	@Test
	void theStateIsOneDocument() {
		this.sync.stopForErase(false).block();
		this.sync.start(BEFORE).block();
		this.sync.removeKey().block();

		List<Document> saved = new ArrayList<>(
				this.mongo.findAll(Document.class, MongoSyncStateStore.COLLECTION).collectList().block());
		assertThat(saved).singleElement()
			.satisfies(found -> assertThat(found.keySet()).containsExactlyInAnyOrder("_id", "firstDay"));
	}

}
