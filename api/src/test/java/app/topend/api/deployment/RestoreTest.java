package app.topend.api.deployment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.BackupEraser;
import app.topend.api.data.application.port.out.EraseLedger.Erase;
import app.topend.api.data.application.port.out.EraseLedger.State;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.deployment.DatabaseMoveTest.Result;
import app.topend.api.planning.adapter.out.mongo.MongoPlanRequestStore;
import app.topend.api.planning.adapter.out.mongo.MongoPlanRuleOrderStore;
import app.topend.api.planning.adapter.out.mongo.MongoPlanRuleStore;
import app.topend.api.planning.adapter.out.mongo.MongoTrainingPlanStore;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Overridden;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.RuleForm;
import app.topend.api.planning.domain.RuleOrder;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.wearable.adapter.out.mongo.MongoSyncStateStore;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import com.mongodb.reactivestreams.client.MongoClient;
import com.mongodb.reactivestreams.client.MongoClients;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

/**
 * Runs deployment/topend-restore.sh against the mongo, backup and erase-backups services of
 * docker-compose.prod.yml in real containers, in a temporary folder; the database lies in a volume,
 * because a folder of a Mac can refuse its file operations. Only systemd is replaced: a
 * small systemctl writes down each call, and starting topend-erase.path with a marker there runs
 * the real replacement of the backups. A docker wrapper can hold the load, cut it
 * off, or fail the stop of the sync.
 */
class RestoreTest {

	static final String MONGO = "topend-restore-test-mongo";

	static final String API = "topend-restore-test-api";

	static final String GARMIN_KEY = "abad1dea0garmin0key";

	static final Duration SEVEN_DAYS = Duration.ofDays(7);

	static final String SYSTEMCTL = """
			#!/bin/bash
			shift
			echo "$*" >> "$TOPEND_ROOT/systemctl.log"
			case "$*" in
			  "show "*) echo dead ;;
			  "start "*topend-erase.path*)
			    ls "$TOPEND_ROOT"/erase/*.marker > /dev/null 2>&1 || exit 0
			    exec "$COMPOSE" --profile backup run --rm --no-deps -T erase-backups < /dev/null ;;
			esac
			""";

	static final String COMPOSE = """
			#!/bin/bash
			exec "$REAL_DOCKER" compose -p topend-restore-test -f "$REPO/docker-compose.prod.yml" \\
			  -f "$TOPEND_ROOT/names.yml" --env-file "$TOPEND_ROOT/.env.prod" "$@"
			""";

	static final String DOCKER = """
			#!/bin/bash
			fault=$(cat "$TOPEND_ROOT/fault" 2>/dev/null)
			case "$fault: $* " in
			  "hold the load:"*mongorestore*)
			    touch "$TOPEND_ROOT/reached"
			    while [ ! -e "$TOPEND_ROOT/go" ]; do sleep 0.2; done ;;
			  "cut the load:"*mongorestore*)
			    head -c 100000 | "$REAL_DOCKER" "$@"
			    exit ;;
			  "fail the stop of the sync:"*wearable_sync*)
			    exit 1 ;;
			esac
			exec "$REAL_DOCKER" "$@"
			""";

	static Path root;

	final List<Process> started = new ArrayList<>();

	@BeforeAll
	static void startTheDatabase() throws Exception {
		root = Files.createTempDirectory("topend-restore").toRealPath();
		Path bin = Files.createDirectory(root.resolve("bin"));
		DatabaseMoveTest.executable(bin.resolve("systemctl"), SYSTEMCTL);
		DatabaseMoveTest.executable(bin.resolve("docker"), DOCKER);
		DatabaseMoveTest.executable(root.resolve("compose"), COMPOSE);
		for (String folder : List.of("mongo-encrypted", "mongo-readable", "backups", "backups-readable", "status",
				"keys", "erase")) {
			Files.createDirectory(root.resolve(folder));
		}
		Files.createFile(root.resolve("status/database-moved"));
		Files.writeString(root.resolve("names.yml"), """
				services:
				  mongo:
				    container_name: %s
				    ports:
				      - "127.0.0.1::27017"
				volumes:
				  database:
				""".formatted(MONGO));
		DatabaseMoveTest.writeEnv(root, "TOPEND_DB_IMAGE=" + DatabaseMoveTest.ENCRYPTED
				+ "\nTOPEND_DB_DIR=database\nTOPEND_DB_ENCRYPTED=true");
		writeKey(DatabaseMoveTest.KEY);
		run("docker", "rm", "-f", API);
		compose("down", "-v", "-t", "60");
		ok(compose("up", "-d", "mongo"));
		waitForMongo();
	}

	@AfterAll
	static void stopTheDatabase() throws Exception {
		compose("--profile", "backup", "down", "-v", "-t", "60");
		inContainer("rm -rf /folder/mongo-encrypted /folder/backups /folder/status /folder/erase");
		try (Stream<Path> files = Files.walk(root)) {
			for (Path file : files.sorted(Comparator.reverseOrder()).toList()) {
				Files.delete(file);
			}
		}
	}

	@BeforeEach
	void emptyTheDatabase() throws Exception {
		inContainer("rm -rf /folder/backups/* /folder/erase/* /folder/status/erase-answered"
				+ " /folder/systemctl.log /folder/fault /folder/reached /folder/go");
		eval("""
				for (const n of t.getCollectionNames()) t.getCollection(n).drop();
				t.meals.createIndex({word: 1});
				const early = new Date('2026-01-01T00:00:00Z');
				for (let n = 1; n <= 12; n++) t.meals.insertOne({_id: 'meal-' + n, word: '%s', savedAt: early});
				const bytes = require('crypto').randomBytes(400000).toString('base64');
				t.photos.insertOne({_id: 'photo-1', jpeg: Binary.createFromBase64(bytes)});
				""".formatted(DatabaseMoveTest.WORD));
	}

	@AfterEach
	void stopWhatIsLeft() throws Exception {
		for (Process process : this.started) {
			DatabaseMoveTest.killTree(process);
		}
		writeKey(DatabaseMoveTest.KEY);
		run("docker", "rm", "-f", API);
	}

	@Test
	void theDatabaseLiesInAVolumeAndNotInAFolderOfTheHost() throws Exception {
		assertThat(ok(run("docker", "inspect", "--format",
				"{{range .Mounts}}{{if eq .Destination \"/data/db\"}}{{.Type}}{{end}}{{end}}", MONGO))
			.output()).isEqualTo("volume");
	}

	@Test
	void everyWaitingEraseGetsSevenDaysAndTheServiceDeletesNoneAtItsStart() throws Exception {
		insertErase("tomorrow", State.waiting, Duration.ofDays(1));
		insertErase("overdue", State.waiting, Duration.ofDays(-3));
		insertErase("deleting", State.deleting, Duration.ofDays(-3));
		insertErase("deleted", State.deleted, Duration.ofDays(-3));
		String archive = backup();

		Instant before = Instant.now();
		restored(archive);

		withTheService((mongo, service) -> {
			service.goOn().block(Duration.ofSeconds(30));
			for (String id : List.of("tomorrow", "overdue", "deleting")) {
				Erase erase = find(mongo, id);
				assertThat(erase.state()).as(id).isEqualTo(State.waiting);
				assertSevenDays(erase, before);
			}
			assertThat(find(mongo, "deleted").state()).isEqualTo(State.deleted);
			assertThat(find(mongo, "deleted").deleteAt()).isBefore(before);
		});
		assertThat(eval("print(t.erased_meals.countDocuments({}))")).isEqualTo("4");
	}

	@Test
	void anEraseCaughtInItsMoveFinishesItAndAnUndoGoesOn() throws Exception {
		insertErase("moving", State.erasing, Duration.ofDays(-3));
		insertErase("undoing", State.undoing, Duration.ofDays(-3));
		eval("t.erases.updateOne({_id: 'undoing'}, {$set: {since: new Date('2026-02-02T00:00:00Z')}})");
		String archive = backup();

		Instant before = Instant.now();
		restored(archive);

		withTheService((mongo, service) -> {
			assertThat(find(mongo, "moving").state()).isEqualTo(State.erasing);
			assertThat(find(mongo, "undoing").state()).isEqualTo(State.undoing);
			service.goOn().block(Duration.ofSeconds(30));
			assertThat(find(mongo, "moving").state()).isEqualTo(State.waiting);
			assertSevenDays(find(mongo, "moving"), before);
			assertThat(find(mongo, "undoing").state()).isEqualTo(State.undone);
		});
		assertThat(eval("print(t.erased_meals.countDocuments({'_id.erase': 'moving'}))")).isEqualTo("13");
		assertThat(eval("print(t.meals.find().toArray().map(m => m._id).join())")).isEqualTo("of-undoing");
	}

	@Test
	void aMarkerReplacesNoBackupUntilTheLoadIsComplete() throws Exception {
		String archive = backup();
		Files.createFile(root.resolve("erase/left.marker"));
		Path keep = Files.createFile(root.resolve("backup.keep"));
		start("perl", "-MFcntl=:flock", "-e", DatabaseMoveTest.HOLD_LOCK, root.resolve("backup.lock").toString(),
				root.resolve("backup.has").toString(), keep.toString());
		await("backup.has");
		Files.writeString(root.resolve("fault"), "hold the load");

		Process restore = start("bash", "deployment/topend-restore.sh", archive);
		await("systemctl.log");
		Thread.sleep(3000);
		assertThat(root.resolve("reached")).as("a running backup is waited for").doesNotExist();
		Files.delete(keep);
		await("reached");

		assertThat(calls()).contains("stop topend-backup.timer topend-erase.path").doesNotContain("start ");
		assertThat(archives()).containsExactly(archive);
		Path nextKeep = Files.createFile(root.resolve("next.keep"));
		start("perl", "-MFcntl=:flock", "-e", DatabaseMoveTest.HOLD_LOCK, root.resolve("backup.lock").toString(),
				root.resolve("next.has").toString(), nextKeep.toString());
		Thread.sleep(3000);
		assertThat(root.resolve("next.has")).as("the lock is held during the load").doesNotExist();

		Files.createFile(root.resolve("go"));
		Result result = finish(restore);
		assertThat(result.exit()).as(withLog(result)).isZero();
		await("next.has");
		Files.delete(nextKeep);
		assertThat(archives()).hasSize(1).doesNotContain(archive);

		Files.delete(root.resolve("fault"));
		inContainer("rm -f /folder/erase/* && chmod -R a+rwX /folder/backups");
		eval("t.meals.deleteMany({})");
		restored(archives().getFirst());
		assertHoldsTheBackup();
	}

	@Test
	void aLoadThatFailsLeavesEveryBackupAndTheUnitsStopped() throws Exception {
		String earlier = backup();
		Thread.sleep(1100);
		String archive = backup();
		assertThat(Files.size(root.resolve("backups/" + archive))).isGreaterThan(200_000);
		Files.createFile(root.resolve("erase/left.marker"));
		Files.writeString(root.resolve("fault"), "cut the load");

		Result result = restore(archive);

		assertThat(result.exit()).as(withLog(result)).isEqualTo(1);
		assertThat(result.output()).contains("the archive could not be loaded", "NOT complete",
				"TopEnd and the backup units stay stopped");
		assertThat(calls()).doesNotContain("start ");
		assertThat(archives()).containsExactly(earlier, archive);

		Files.delete(root.resolve("fault"));
		Files.delete(root.resolve("erase/left.marker"));
		restored(archive);
		assertHoldsTheBackup();
	}

	@Test
	void whatWasSavedAfterTheBackupIsGone() throws Exception {
		String archive = backup();
		eval("t.meals.insertOne({_id: 'later'}); t.plan_versions.insertOne({_id: 'later'});"
				+ " t.meals.deleteOne({_id: 'meal-3'}); t.meals.updateOne({_id: 'meal-4'}, {$set: {word: 'changed'}})");

		Result result = restored(archive);

		assertThat(result.output()).contains("repeat every erase you made since that backup");
		assertHoldsTheBackup();
		assertThat(eval("print(t.getCollectionNames().sort().join())")).isEqualTo("meals,photos");
	}

	@Test
	void aWrongKeyOrACutArchiveLeavesTheDatabaseAsItWas() throws Exception {
		String archive = backup();
		eval("t.meals.insertOne({_id: 'later', word: 'later'})");

		writeKey(DatabaseMoveTest.OTHER_KEY);
		assertLeavesTheDatabase(restore(archive));

		writeKey(DatabaseMoveTest.KEY);
		byte[] whole = Files.readAllBytes(root.resolve("backups/" + archive));
		String cut = "topend-20260101T000000Z.archive.gz.gpg";
		Files.write(root.resolve("backups/" + cut), Arrays.copyOf(whole, whole.length - 1000));
		assertLeavesTheDatabase(restore(cut));
	}

	@Test
	void refusesWhileTheServiceRunsAndWithoutAnArchive() throws Exception {
		String archive = backup();
		eval("t.meals.insertOne({_id: 'later'})");
		ok(run("docker", "run", "-d", "--rm", "--name", API, "--network", "none", "--entrypoint", "/bin/sh",
				DatabaseMoveTest.ENCRYPTED, "-c", "sleep 600"));

		Result running = restore(archive);
		assertThat(running.exit()).as(withLog(running)).isEqualTo(1);
		assertThat(running.output()).contains("refused: TopEnd runs");

		ok(run("docker", "rm", "-f", API));
		assertThat(restore("topend-20250101T000000Z.archive.gz.gpg").output()).contains("refused: no such archive");
		assertThat(restore("../backups/" + archive).exit()).isEqualTo(2);

		assertThat(root.resolve("systemctl.log")).doesNotExist();
		assertThat(eval("print(t.meals.countDocuments({}))")).isEqualTo("13");
	}

	@Test
	void aRunningSyncIsStoppedByTheRestoreAndKeepsItsKeyAndRecords() throws Exception {
		insertSync("trouble: 'limited', missing: ['sleep'], againAt: new Date('2026-02-01T09:00:00Z')");
		String archive = backup();
		eval("t.wearable_sync.updateOne({_id: 'garmin'}, {$unset: {key: '', lastDay: ''}});"
				+ " t.wearable_days.deleteMany({}); t.wearable_activities.deleteMany({})");

		Result result = restored(archive);

		assertThat(result.output()).contains("nothing is fetched from Garmin until you start the sync in Settings");
		assertStoppedByTheRestore();
		assertThat(eval("print(t.wearable_days.find().toArray().map(d => d._id + d.note).join(),"
				+ " t.wearable_activities.find().toArray().map(a => a._id + a.note).join())"))
			.isEqualTo("2026-01-31kept activity-1kept");
	}

	@Test
	void aSyncStoppedByAnEraseStaysStopped() throws Exception {
		insertSync("stoppedBy: 'erase'");
		String archive = backup();
		eval("t.wearable_sync.updateOne({_id: 'garmin'}, {$unset: {stoppedBy: ''}})");

		restored(archive);

		assertStoppedByTheRestore();
	}

	@Test
	void aBackupFromBeforeTheSyncGetsNoSync() throws Exception {
		String archive = backup();
		insertSync("");

		restored(archive);

		assertThat(eval("print(t.getCollectionNames().sort().join())")).isEqualTo("meals,photos");
		assertHoldsTheBackup();
	}

	@Test
	void aSyncThatCannotBeStoppedIsNoFinishedRestore() throws Exception {
		insertSync("");
		String archive = backup();
		Files.writeString(root.resolve("fault"), "fail the stop of the sync");

		Result result = restore(archive);

		assertThat(result.exit()).as(withLog(result)).isEqualTo(1);
		assertThat(result.output())
			.contains("the sync with Garmin could not be stopped", "TopEnd and the backup units stay stopped")
			.doesNotContain("restored", "nothing is fetched", "start TopEnd now");
		assertThat(calls()).doesNotContain("start ");
		assertThat(archives()).containsExactly(archive);

		Files.delete(root.resolve("fault"));
		restored(archive);
		assertStoppedByTheRestore();
	}

	@Test
	void rulesRequestsAndPlansComeBackAsTheyWere() throws Exception {
		Instant at = Instant.parse("2027-01-04T08:00:00Z");
		LocalDate monday = LocalDate.of(2027, 1, 4);
		RuleVersion rule = new RuleVersion("r-1", "r", null, RuleVersion.Action.version,
				new RuleForm(RuleForm.Type.most, null, null, 5, null, null, null), "owner", at);
		RuleOrder order = new RuleOrder(RuleOrder.RULES, List.of("r"), "owner", at);
		PlanRequest request = new PlanRequest("q", PlanKind.week, monday, monday.plusDays(6), monday, "UTC", at,
				PlanRequest.End.written, null, "p", new Made("invented", 38, 5200, 1), "owner", at);
		TrainingPlanVersion plan = new TrainingPlanVersion("p-1", "p", null, TrainingPlanVersion.Action.confirm,
				PlanKind.week, monday, "UTC",
				Days.of(Map.of(monday,
						List.of(new PlannedSession(LocalTime.of(18, 0), "Run", 40, Effort.easy, "Invented.",
								new Aim(Aim.Kind.goal, "g"))),
						monday.plusDays(1), List.of())),
				List.of(KeptRule.of(rule)), List.of(new Overridden("r", at)), null, "owner", at);
		withTheService((mongo, service) -> {
			new MongoPlanRuleStore(mongo).add(rule).block(Duration.ofSeconds(30));
			new MongoPlanRuleOrderStore(mongo).save(order).block(Duration.ofSeconds(30));
			new MongoPlanRequestStore(mongo).save(request).block(Duration.ofSeconds(30));
			new MongoTrainingPlanStore(mongo).add(plan).block(Duration.ofSeconds(30));
		});
		String archive = backup();
		eval("for (const n of ['plan_rules', 'plan_rule_order', 'plan_requests', 'training_plan_versions'])"
				+ " t.getCollection(n).drop()");

		restored(archive);

		withTheService((mongo, service) -> {
			assertThat(new MongoPlanRuleStore(mongo).all().collectList().block(Duration.ofSeconds(30)))
				.containsExactly(rule);
			assertThat(new MongoPlanRuleOrderStore(mongo).find().block(Duration.ofSeconds(30))).isEqualTo(order);
			assertThat(new MongoPlanRequestStore(mongo).all().collectList().block(Duration.ofSeconds(30)))
				.containsExactly(request);
			assertThat(new MongoTrainingPlanStore(mongo).all().collectList().block(Duration.ofSeconds(30)))
				.containsExactly(plan);
		});
	}

	interface Check {

		void run(ReactiveMongoTemplate mongo, EraseService service) throws Exception;

	}

	/** The real erase service, on the restored database, with one store and no backups to ask for. */
	static void withTheService(Check check) throws Exception {
		String address = ok(run("docker", "port", MONGO, "27017/tcp")).output().lines().findFirst().orElseThrow();
		Records meals = new Records() {
			@Override
			public Part part() {
				return Part.meals;
			}

			@Override
			public List<Kind> kinds() {
				return List.of(new Kind("meals", "meals", List.of("savedAt"), Flux.empty(), Mono.just(0L)));
			}

			@Override
			public Mono<Live> live() {
				return Mono.just(Live.NOTHING);
			}
		};
		BackupEraser backups = new BackupEraser() {
			@Override
			public Mono<Void> check() {
				return Mono.empty();
			}

			@Override
			public Mono<Void> replaceBackups() {
				return Mono.empty();
			}
		};
		try (MongoClient client = MongoClients
			.create("mongodb://topend:" + DatabaseMoveTest.PASSWORD + "@" + address + "/topend?authSource=topend")) {
			ReactiveMongoTemplate mongo = new ReactiveMongoTemplate(client, "topend");
			check.run(mongo, new EraseService(List.of(meals), List.of(), new MongoEraseLedger(mongo),
					new MongoErasedRecords(mongo), backups));
		}
	}

	static Erase find(ReactiveMongoTemplate mongo, String id) {
		return new MongoEraseLedger(mongo).find(id).block(Duration.ofSeconds(30));
	}

	static void assertSevenDays(Erase erase, Instant restoredAfter) {
		assertThat(erase.deleteAt()).as(erase.id())
			.isCloseTo(restoredAfter.plus(SEVEN_DAYS), within(Duration.ofMinutes(5)));
	}

	/** An erase of the meals with one record of its own set aside. */
	static void insertErase(String id, State state, Duration due) throws Exception {
		eval("""
				const asked = new Date('2026-02-01T00:00:00Z');
				t.erases.insertOne({_id: '%1$s', part: 'meals', erasedAt: asked, state: '%2$s', since: asked,
				  deleteAt: new Date(Date.now() + %3$d), author: 'owner'});
				t.erased_meals.insertOne({_id: {erase: '%1$s', id: 'of-%1$s'},
				  doc: {_id: 'of-%1$s', savedAt: new Date('2026-01-01T00:00:00Z')}});
				""".formatted(id, state, due.toMillis()));
	}

	/** A sync with its key and first day, one day and one activity; {@code more} adds fields to its state. */
	static void insertSync(String more) throws Exception {
		eval("""
				t.wearable_sync.insertOne({_id: 'garmin', key: '%s', lastDay: '2027-01-31', firstDay: '2026-01-01',
				  lastSyncAt: new Date('2026-02-01T08:00:00Z'), morningOf: '2026-02-01', %s});
				t.wearable_days.insertOne({_id: '2026-01-31', note: 'kept'});
				t.wearable_activities.insertOne({_id: 'activity-1', note: 'kept'});
				""".formatted(GARMIN_KEY, more));
	}

	/** All else in the state of {@link #insertSync} is as it was, without the trouble of the last run. */
	static void assertStoppedByTheRestore() throws Exception {
		withTheService((mongo, service) -> {
			MongoSyncStateStore sync = new MongoSyncStateStore(mongo);
			assertThat(sync.state().block(Duration.ofSeconds(30)))
				.isEqualTo(new SyncState(true, LocalDate.parse("2027-01-31"), LocalDate.parse("2026-01-01"),
						StoppedBy.restore, null, Set.of(), null, Instant.parse("2026-02-01T08:00:00Z"),
						LocalDate.parse("2026-02-01")));
			assertThat(sync.key().block(Duration.ofSeconds(30)).value()).isEqualTo(GARMIN_KEY);
		});
	}

	void assertLeavesTheDatabase(Result result) throws Exception {
		assertThat(result.exit()).as(withLog(result)).isEqualTo(1);
		assertThat(result.output()).contains("the archive does not open",
				"the records in production are as they were");
		assertThat(eval("print(t.meals.countDocuments({}), t.meals.countDocuments({_id: 'later'}),"
				+ " t.photos.countDocuments({}))"))
			.isEqualTo("13 1 1");
		assertThat(calls()).doesNotContain("start ");
	}

	static void assertHoldsTheBackup() throws Exception {
		assertThat(eval("print(t.meals.countDocuments({word: '" + DatabaseMoveTest.WORD + "'}),"
				+ " t.meals.countDocuments({}), t.meals.getIndexes().length,"
				+ " t.photos.findOne({_id: 'photo-1'}).jpeg.length())"))
			.isEqualTo("12 12 2 400000");
	}

	/** The real backup service; its archive belongs to the container's root, as the runner's account does. */
	static String backup() throws Exception {
		List<String> before = archives();
		ok(compose("--profile", "backup", "run", "--rm", "--no-deps", "-T", "backup"));
		inContainer("chmod -R a+rwX /folder/backups");
		return archives().stream().filter(name -> !before.contains(name)).findFirst().orElseThrow();
	}

	static List<String> archives() throws IOException {
		try (Stream<Path> files = Files.list(root.resolve("backups"))) {
			return files.map(file -> file.getFileName().toString())
				.filter(name -> name.startsWith("topend-"))
				.sorted()
				.toList();
		}
	}

	static String calls() throws IOException {
		return Files.readString(root.resolve("systemctl.log"));
	}

	Result restored(String archive) throws Exception {
		Result result = restore(archive);
		assertThat(result.exit()).as(withLog(result)).isZero();
		assertThat(calls()).contains("start topend-backup.timer topend-erase.path");
		return result;
	}

	Result restore(String archive) throws Exception {
		return finish(start("bash", "deployment/topend-restore.sh", archive));
	}

	static String withLog(Result result) throws IOException {
		Path log = root.resolve("restore.log");
		return result.output() + "\n" + (Files.exists(log) ? Files.readString(log) : "no restore.log");
	}

	static void writeKey(String key) throws IOException {
		Files.writeString(root.resolve("keys/data-key"), key + "\n");
	}

	static void await(String file) throws Exception {
		long end = System.nanoTime() + Duration.ofMinutes(3).toNanos();
		while (!Files.exists(root.resolve(file))) {
			assertThat(System.nanoTime()).as("waiting for " + file).isLessThan(end);
			Thread.sleep(200);
		}
	}

	static Result compose(String... arguments) throws Exception {
		List<String> line = new ArrayList<>(List.of(root.resolve("compose").toString()));
		line.addAll(List.of(arguments));
		return run(line.toArray(String[]::new));
	}

	static String inContainer(String command) throws Exception {
		return ok(run("docker", "run", "--rm", "--network", "none", "--user", "0:0", "-v", root + ":/folder",
				"--entrypoint", "/bin/sh", DatabaseMoveTest.ENCRYPTED, "-ec", command))
			.output();
	}

	static String eval(String js) throws Exception {
		return ok(run("docker", "exec", MONGO, "mongosh", "--quiet", "--nodb", "--eval",
				DatabaseMoveTest.AS_TOPEND + js))
			.output();
	}

	/** Ready once the image has replaced its own process: before that a temporary database answers. */
	static void waitForMongo() throws Exception {
		long end = System.nanoTime() + Duration.ofMinutes(2).toNanos();
		while (true) {
			Result process = run("docker", "exec", MONGO, "sh", "-c", "tr '\\0' ' ' < /proc/1/cmdline");
			if (process.output().startsWith("mongod ") && run("docker", "exec", MONGO, "mongosh", "--quiet", "--nodb",
					"--eval", DatabaseMoveTest.AS_TOPEND + "t.runCommand({ping: 1})")
				.exit() == 0) {
				return;
			}
			assertThat(System.nanoTime()).as("waiting for the database: %s", process.output()).isLessThan(end);
			Thread.sleep(500);
		}
	}

	Process start(String... command) throws IOException {
		Process process = launch(command);
		this.started.add(process);
		return process;
	}

	static Process launch(String... command) throws IOException {
		List<String> line = new ArrayList<>(List.of(command));
		Path fake = root.resolve("bin").resolve(command[0]);
		if (Files.exists(fake)) {
			line.set(0, fake.toString());
		}
		ProcessBuilder builder = new ProcessBuilder(line).redirectErrorStream(true)
			.directory(DatabaseMoveTest.REPO.toFile())
			.redirectInput(Path.of("/dev/null").toFile())
			.redirectOutput(Files.createTempFile(root, "output", ".txt").toFile());
		builder.environment()
			.putAll(Map.of("PATH", root.resolve("bin") + ":" + System.getenv("PATH"), "REAL_DOCKER",
					DatabaseMoveTest.realDocker(), "COMPOSE", root.resolve("compose").toString(), "REPO",
					DatabaseMoveTest.REPO.toString(), "TOPEND_ROOT", root.toString(), "TOPEND_API", API,
					"TOPEND_MONGO", MONGO));
		Process process = builder.start();
		DatabaseMoveTest.OUTPUTS.put(process.pid(), builder.redirectOutput().file().toPath());
		return process;
	}

	static Result run(String... command) throws Exception {
		return DatabaseMoveTest.finish(launch(command));
	}

	/** Every restore ends here: what it prints is checked for records, counts, keys and passwords, its log for the Garmin key. */
	static Result finish(Process restore) throws Exception {
		Result result = DatabaseMoveTest.finish(restore);
		assertThat(result.output())
			.doesNotContain(DatabaseMoveTest.WORD, DatabaseMoveTest.KEY, DatabaseMoveTest.OTHER_KEY,
					DatabaseMoveTest.PASSWORD, DatabaseMoveTest.ROOT_PASSWORD, GARMIN_KEY)
			.doesNotContainPattern("\\d");
		if (Files.exists(root.resolve("restore.log"))) {
			assertThat(Files.readString(root.resolve("restore.log"))).doesNotContain(GARMIN_KEY);
		}
		return result;
	}

	static Result ok(Result result) {
		return DatabaseMoveTest.ok(result);
	}

}
