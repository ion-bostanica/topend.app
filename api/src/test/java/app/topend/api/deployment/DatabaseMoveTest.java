package app.topend.api.deployment;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Runs deployment/topend-move.sh, topend-mongo.sh and the mongo service of
 * docker-compose.prod.yml against real containers in a temporary folder. Only systemd is
 * replaced: a small systemctl starts and stops that mongo service and writes down each call.
 * A docker wrapper passes everything on, and can break or hold one step.
 */
class DatabaseMoveTest {

	static final String PLAIN = "docker.io/library/mongo:8";

	static final String ENCRYPTED = "docker.io/percona/percona-server-mongodb:8.0.40-17";

	static final String MONGO = "topend-move-test-mongo";

	static final String WORD = "Zyqvorinolexabrumquist";

	static final String KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";

	static final String OTHER_KEY = "ZmVkY2JhOTg3NjU0MzIxMGZlZGNiYTk4NzY1NDMyMTA=";

	static final String ROOT_PASSWORD = "abad1dea0root0password";

	static final String PASSWORD = "abad1dea0topend0password";

	static final String AS_TOPEND = "const t = new Mongo('mongodb://topend:' + process.env.TOPEND_DB_PASSWORD"
			+ " + '@127.0.0.1:27017/topend?authSource=topend').getDB('topend');";

	static final String COUNTS = "for (const n of t.getCollectionNames().sort())"
			+ " print(n, t[n].countDocuments({}), t[n].getIndexes().length)";

	static final String SEEDED = "meal_versions 3 1\nmeals 12 2\nphotos 1 1\nproposals 2 1";

	static final String SYSTEMCTL = """
			#!/bin/bash
			shift
			echo "$*" >> "$TOPEND_ROOT/systemctl.log"
			case "$*" in
			  "stop topend.service") exec "$COMPOSE" down -t 60 ;;
			  "start topend.service") exec "$COMPOSE" up -d mongo ;;
			  "show "*) cat "$TOPEND_ROOT/substate" 2>/dev/null || echo dead ;;
			esac
			""";

	static final String COMPOSE = """
			#!/bin/bash
			exec "$REAL_DOCKER" compose -p topend-move-test -f "$REPO/docker-compose.prod.yml" \\
			  -f "$TOPEND_ROOT/names.yml" --env-file "$TOPEND_ENV_FILE" "$@"
			""";

	static final String DOCKER = """
			#!/bin/bash
			fault=$(cat "$TOPEND_ROOT/fault" 2>/dev/null)
			on_new() { "$REAL_DOCKER" exec topend-move-new mongosh --quiet --nodb --eval "$AS_TOPEND $1" < /dev/null; }
			hold() {
			  touch "$TOPEND_ROOT/reached"
			  while [ ! -e "$TOPEND_ROOT/go" ]; do sleep 0.2; done
			}
			case "$fault: $* " in
			  "old does not start:"*" --name topend-move-old "*) echo "no such luck" >&2; exit 125 ;;
			  "record left out:"*mongorestore*)
			    "$REAL_DOCKER" "$@" || exit
			    on_new "if (t.meals.deleteOne({_id: 'meal-7'}).deletedCount !== 1) throw new Error('nothing to leave out')"
			    exit ;;
			  "duplicate key:"*mongorestore*)
			    on_new "t.meals.createIndex({word: 1}, {unique: true});
			      t.meals.insertMany([{_id: 'x', word: '$WORD'}, {_id: 'y', word: 'y'}])" >&2 || exit ;;
			  "hold the restore:"*mongorestore*) hold ;;
			  "hold the settling:"*" rm -f "*) hold ;;
			esac
			exec "$REAL_DOCKER" "$@"
			""";

	static final String HOLD_LOCK = "open(my $f, '>>', $ARGV[0]) or die; flock($f, LOCK_EX) or die;"
			+ " open(my $g, '>', $ARGV[1]) or die; close $g; sleep 1 while -e $ARGV[2]";

	static final Path REPO = Path.of("").toAbsolutePath().getParent();

	static final Path SCRIPT = REPO.resolve("deployment/topend-move.sh");

	static final Map<Long, Path> OUTPUTS = new ConcurrentHashMap<>();

	static Path base;

	static Path template;

	Path root;

	final List<Process> started = new ArrayList<>();

	record Result(int exit, String output) {
	}

	@BeforeAll
	static void writeAnOldDatabase() throws Exception {
		base = Files.createTempDirectory("topend-move").toRealPath();
		Path bin = Files.createDirectory(base.resolve("bin"));
		executable(bin.resolve("systemctl"), SYSTEMCTL);
		executable(bin.resolve("docker"), DOCKER);
		executable(base.resolve("compose"), COMPOSE);
		template = Files.createDirectory(base.resolve("template"));
		layOut(template);
		Files.createDirectory(template.resolve("mongo"));

		ok(finish(start(template, "bash", SCRIPT.toString(), "pull")));
		ok(finish(start(template, "systemctl", "--user", "stop", "topend.service")));
		finish(start(template, "docker", "rm", "-f", "topend-move-old", "topend-move-new"));
		ok(finish(start(template, "systemctl", "--user", "start", "topend.service")));
		waitForMongo(template);
		eval(template, """
				t.meals.createIndex({word: 1}, {unique: true});
				for (let n = 1; n <= 12; n++) t.meals.insertOne({_id: 'meal-' + n, word: n === 1 ? '%s' : 'word-' + n});
				for (let n = 1; n <= 3; n++) t.meal_versions.insertOne({meal: 'meal-1', version: n});
				for (let n = 1; n <= 2; n++) t.proposals.insertOne({status: 'confirmed'});
				t.photos.insertOne({_id: 'photo-1', jpeg: Binary.createFromBase64(Buffer.alloc(300000, 7).toString('base64'))});
				""".formatted(WORD));
		assertThat(eval(template, COUNTS)).isEqualTo(SEEDED);
		ok(finish(start(template, "systemctl", "--user", "stop", "topend.service")));
	}

	@BeforeEach
	void copyTheOldDatabase() throws Exception {
		this.root = Files.createTempDirectory(base, "srv");
		layOut(this.root);
		inContainer(base, "cp -a /folder/template/mongo /folder/" + this.root.getFileName() + "/mongo");
	}

	@AfterEach
	void stopEverything() throws Exception {
		Files.deleteIfExists(this.root.resolve("fault"));
		for (Process process : this.started) {
			killTree(process);
		}
		finish(start(this.root, "docker", "rm", "-f", "topend-move-old", "topend-move-new"));
		finish(start(this.root, "systemctl", "--user", "stop", "topend.service"));
		inContainer(base, "rm -rf /folder/" + this.root.getFileName());
	}

	@AfterAll
	static void deleteTheFolder() throws Exception {
		finish(start(template, "systemctl", "--user", "stop", "topend.service"));
		inContainer(base, "rm -rf /folder/template /folder/srv*");
		try (Stream<Path> files = Files.walk(base)) {
			for (Path file : files.sorted(Comparator.reverseOrder()).toList()) {
				Files.delete(file);
			}
		}
	}

	@Test
	void movesEveryRecordOnceAndSetsTheReadableFilesAside() throws Exception {
		inContainer(this.root, "chown 0:0 /folder/mongo-encrypted && chmod 755 /folder/mongo-encrypted");
		Files.writeString(this.root.resolve("backups/topend-20261222T033000Z.archive.gz"), "readable");
		Files.writeString(this.root.resolve("backups/topend-20261223T033000Z.archive.gz.gpg"), "encrypted");

		Result deploy = deploy();

		assertThat(deploy.exit()).as(withLog(deploy)).isZero();
		assertPrintsNothingPrivate(deploy);
		assertRunsEncrypted();
		assertThat(eval(this.root, COUNTS)).isEqualTo(SEEDED);
		assertThat(eval(this.root, "print(t.photos.findOne({_id: 'photo-1'}).jpeg.length())")).isEqualTo("300000");
		assertThat(this.root.resolve("mongo")).isRegularFile();
		assertThat(inContainer(this.root, "ls -A /folder/mongo-readable")).contains("WiredTiger");
		assertThat(names("backups")).containsExactly("topend-20261223T033000Z.archive.gz.gpg");
		assertThat(names("backups-readable")).containsExactly("topend-20261222T033000Z.archive.gz");

		write("after-the-move");
		Files.delete(this.root.resolve("systemctl.log"));
		Process backup = holdLock("backup");
		await("backup.has");
		Result again = finish(script("move"));
		Result settled = finish(script("settle"));
		assertThat(backup.isAlive()).isTrue();
		Files.delete(this.root.resolve("backup.keep"));
		assertThat(again.exit()).as(again.output()).isZero();
		assertThat(settled.exit()).as(settled.output()).isZero();
		assertThat(Files.readString(this.root.resolve("systemctl.log"))).doesNotContain("stop ");
		assertThat(eval(this.root, "print(t.meals.countDocuments({}))")).isEqualTo("13");
		assertHolds("after-the-move");
	}

	@Test
	void theEncryptedFolderIsUnreadableAndTheOldComposeFileStartsNothing() throws Exception {
		Result deploy = deploy();
		assertThat(deploy.exit()).as(withLog(deploy)).isZero();
		waitForMongo(this.root);
		ok(finish(start(this.root, "systemctl", "--user", "stop", "topend.service")));

		assertThat(filesWithTheWord("mongo-readable")).isNotEmpty();
		assertThat(filesWithTheWord("mongo-encrypted")).isEmpty();

		Files.writeString(this.root.resolve("keys/data-key"), OTHER_KEY + "\n");
		assertThat(runMongo().exit()).isNotZero();

		Path before = this.root.resolve("before.yml");
		Files.writeString(before, """
				services:
				  mongo:
				    image: %s
				    environment:
				      MONGO_INITDB_ROOT_USERNAME: admin
				      MONGO_INITDB_ROOT_PASSWORD: %s
				    volumes:
				      - %s/mongo:/data/db:Z
				""".formatted(PLAIN, ROOT_PASSWORD, this.root));
		Result old = finish(start(this.root, "docker", "compose", "-p", "topend-move-before", "-f", before.toString(),
				"run", "--rm", "-T", "mongo"));
		finish(start(this.root, "docker", "compose", "-p", "topend-move-before", "-f", before.toString(), "down"));
		assertThat(old.exit()).as(old.output()).isNotZero();
		assertThat(this.root.resolve("mongo")).isRegularFile();
	}

	@Test
	void goesBackToTheOldDatabaseWhenOneRecordIsLeftOut() throws Exception {
		fault("record left out");
		Result deploy = deploy();
		assertThat(deploy.output()).as(withLog(deploy)).contains("does not hold the same records");
		assertWentBack(deploy);
	}

	@Test
	void goesBackToTheOldDatabaseWhenTheRestoreReportsADuplicateKey() throws Exception {
		fault("duplicate key");
		Result deploy = deploy();
		assertThat(Files.readString(this.root.resolve("move.log"))).contains("duplicate key");
		assertWentBack(deploy);
	}

	@Test
	void goesBackWhenTheOldDatabaseDoesNotStart() throws Exception {
		fault("old does not start");
		Result deploy = deploy();
		assertThat(deploy.output()).as(withLog(deploy)).contains("the old database did not start");
		assertWentBack(deploy);
	}

	@Test
	void aMoveKilledBeforeTheMarkerGoesBackAndTheNextDeployMovesEverything() throws Exception {
		fault("hold the restore");
		Process move = script("move");
		await("reached");
		killTree(move);
		clearFault();

		Result settled = finish(script("settle"));
		assertThat(settled.exit()).as(settled.output()).isZero();
		assertRunsPlain();
		write("after-the-kill");

		Result deploy = deploy();
		assertThat(deploy.exit()).as(withLog(deploy)).isZero();
		assertRunsEncrypted();
		assertHolds("after-the-kill");
		assertThat(eval(this.root, "print(t.meals.countDocuments({}))")).isEqualTo("13");
	}

	@Test
	void aMoveKilledAfterTheMarkerEndsOnTheEncryptedDatabase() throws Exception {
		Result moved = finish(script("move"));
		assertThat(moved.exit()).as(withLog(moved)).isZero();
		fault("hold the settling");
		Process settling = script("settle");
		await("reached");
		killTree(settling);
		clearFault();
		assertThat(this.root.resolve("status/database-moved")).exists();
		assertThat(Files.readString(this.root.resolve(".env.prod"))).contains("TOPEND_DB_ENCRYPTED=false");

		Result settled = finish(script("settle"));
		assertThat(settled.exit()).as(settled.output()).isZero();
		assertRunsEncrypted();
		write("after-the-kill");

		Result deploy = deploy();
		assertThat(deploy.exit()).as(withLog(deploy)).isZero();
		assertRunsEncrypted();
		assertHolds("after-the-kill");
		assertThat(eval(this.root, "print(t.meals.countDocuments({}))")).isEqualTo("13");
	}

	@Test
	void theMoveAndABackupWaitForEachOther() throws Exception {
		Path substate = this.root.resolve("substate");
		Files.writeString(substate, "start\n");
		Process backup = holdLock("backup");
		await("backup.has");
		fault("hold the restore");

		Process move = script("move");
		await("systemctl.log");
		Thread.sleep(3000);
		assertThat(Files.readString(this.root.resolve("systemctl.log"))).contains("stop topend-erase.path")
			.doesNotContain("stop topend.service");
		Files.delete(substate);
		Thread.sleep(3000);
		assertThat(Files.readString(this.root.resolve("systemctl.log"))).doesNotContain("stop topend.service");
		Files.delete(this.root.resolve("backup.keep"));
		assertThat(backup.waitFor(30, TimeUnit.SECONDS)).isTrue();

		await("reached");
		Process replacement = holdLock("replacement");
		Thread.sleep(3000);
		assertThat(this.root.resolve("replacement.has")).doesNotExist();
		Files.createFile(this.root.resolve("go"));
		Result moved = finish(move);
		assertThat(moved.exit()).as(withLog(moved)).isZero();
		await("replacement.has");
		Files.delete(this.root.resolve("replacement.keep"));
		assertThat(replacement.waitFor(30, TimeUnit.SECONDS)).isTrue();
	}

	@Test
	void refusesTheDatabaseTheMarkerRulesOut() throws Exception {
		Path moved = this.root.resolve("status/database-moved");
		Files.createFile(moved);
		String encrypted = ok(finish(script("values"))).output();
		Result plain = runMongo();
		assertThat(plain.exit()).isNotZero();
		assertThat(plain.output()).contains("refused: the records moved");

		Files.delete(moved);
		writeEnv(this.root, encrypted);
		Result early = runMongo();
		assertThat(early.exit()).isNotZero();
		assertThat(early.output()).contains("refused: the records are still in the plain database");
		assertThat(inContainer(this.root, "ls -A /folder/mongo-encrypted")).isEmpty();
	}

	/** What deploy.yml and topend-move.service do, up to the restart. */
	Result deploy() throws Exception {
		writeEnv(this.root, finish(script("values")).output());
		Result move = finish(script("move"));
		Result settle = finish(script("settle"));
		if (move.exit() == 0) {
			ok(finish(start(this.root, "systemctl", "--user", "stop", "topend.service")));
			ok(finish(start(this.root, "systemctl", "--user", "start", "topend.service")));
		}
		return new Result(move.exit() != 0 ? move.exit() : settle.exit(), move.output() + "\n" + settle.output());
	}

	String withLog(Result deploy) throws Exception {
		return deploy.output() + "\n" + moveLog();
	}

	/** The containers' own logs reach move.log only through `settle`, so what still stands is read here. */
	String moveLog() throws Exception {
		Path log = this.root.resolve("move.log");
		StringBuilder text = new StringBuilder(Files.exists(log) ? Files.readString(log) : "no move.log");
		for (String name : List.of("topend-move-old", "topend-move-new")) {
			text.append("\n").append(finish(start(this.root, "docker", "inspect", "-f", "{{json .State}}", name)).output());
			text.append("\n").append(finish(start(this.root, "docker", "logs", name)).output());
		}
		return text.toString();
	}

	void assertWentBack(Result deploy) throws Exception {
		assertThat(deploy.exit()).as(withLog(deploy)).isNotZero();
		assertPrintsNothingPrivate(deploy);
		assertThat(this.root.resolve("status/database-moved")).doesNotExist();
		assertThat(inContainer(this.root, "ls -A /folder/mongo-encrypted")).isEmpty();
		assertThat(inContainer(this.root, "ls -A /folder/mongo-readable")).isEmpty();
		assertRunsPlain();
		assertThat(eval(this.root, COUNTS)).isEqualTo(SEEDED);
	}

	void assertPrintsNothingPrivate(Result result) {
		assertThat(result.output()).doesNotContain(WORD, KEY, PASSWORD, ROOT_PASSWORD).doesNotContainPattern("\\d");
	}

	void assertRunsPlain() throws Exception {
		assertThat(Files.readString(this.root.resolve(".env.prod"))).contains("TOPEND_DB_IMAGE=" + PLAIN + "\n",
				"TOPEND_DB_DIR=" + this.root + "/mongo\n", "TOPEND_DB_ENCRYPTED=false\n");
		waitForMongo(this.root);
		assertThat(finish(start(this.root, "docker", "inspect", "-f", "{{.Config.Image}}", MONGO)).output())
			.isEqualTo(PLAIN);
	}

	void assertRunsEncrypted() throws Exception {
		assertThat(Files.readString(this.root.resolve(".env.prod")))
			.contains("TOPEND_DB_IMAGE=" + ENCRYPTED + "\n", "TOPEND_DB_DIR=" + this.root + "/mongo-encrypted\n",
					"TOPEND_DB_ENCRYPTED=true\n")
			.doesNotContain("TOPEND_DB_ENCRYPTED=false");
		waitForMongo(this.root);
		assertThat(finish(start(this.root, "docker", "inspect", "-f", "{{.Config.Image}}", MONGO)).output())
			.isEqualTo(ENCRYPTED);
	}

	void write(String id) throws Exception {
		eval(this.root, "t.meals.insertOne({_id: '" + id + "', word: '" + id + "'})");
	}

	void assertHolds(String id) throws Exception {
		assertThat(eval(this.root, "print(t.meals.countDocuments({_id: '" + id + "'}))")).isEqualTo("1");
	}

	String filesWithTheWord(String folder) throws Exception {
		return inContainer(this.root, "grep -rlaF " + WORD + " /folder/" + folder + " || [ $? -eq 1 ]");
	}

	List<String> names(String folder) throws IOException {
		try (Stream<Path> files = Files.list(this.root.resolve(folder))) {
			return files.map(file -> file.getFileName().toString()).sorted().toList();
		}
	}

	void fault(String fault) throws IOException {
		Files.writeString(this.root.resolve("fault"), fault);
	}

	void clearFault() throws IOException {
		Files.delete(this.root.resolve("fault"));
		Files.delete(this.root.resolve("reached"));
	}

	/** The mongo service in the foreground: it ends by itself only when it refuses to start. */
	Result runMongo() throws Exception {
		return finish(start(this.root, base.resolve("compose").toString(), "run", "--rm", "--no-deps", "-T", "mongo"));
	}

	Process script(String command) throws IOException {
		Process process = start(this.root, "bash", SCRIPT.toString(), command);
		this.started.add(process);
		return process;
	}

	/** Takes the lock as a backup does and keeps it while its .keep file is there. */
	Process holdLock(String name) throws IOException {
		Path keep = Files.createFile(this.root.resolve(name + ".keep"));
		Process process = start(this.root, "perl", "-MFcntl=:flock", "-e", HOLD_LOCK,
				this.root.resolve("backup.lock").toString(), this.root.resolve(name + ".has").toString(),
				keep.toString());
		this.started.add(process);
		return process;
	}

	void await(String file) throws Exception {
		long end = System.nanoTime() + Duration.ofMinutes(3).toNanos();
		while (!Files.exists(this.root.resolve(file))) {
			if (System.nanoTime() >= end) {
				throw new AssertionError("waiting for " + file + "\n" + moveLog());
			}
			Thread.sleep(200);
		}
	}

	/** SIGKILL to the script and all it started, as systemd does with a unit. */
	static void killTree(Process process) throws Exception {
		List<ProcessHandle> children = process.descendants().toList();
		process.destroyForcibly().waitFor();
		children.forEach(ProcessHandle::destroyForcibly);
	}

	static void layOut(Path root) throws IOException {
		for (String folder : List.of("mongo-encrypted", "mongo-readable", "backups", "backups-readable", "status",
				"keys")) {
			Files.createDirectory(root.resolve(folder));
		}
		Files.writeString(root.resolve("keys/data-key"), KEY + "\n");
		Files.writeString(root.resolve("names.yml"), "services:\n  mongo:\n    container_name: " + MONGO + "\n");
		writeEnv(root, "TOPEND_DB_IMAGE=" + PLAIN + "\nTOPEND_DB_DIR=" + root + "/mongo\nTOPEND_DB_ENCRYPTED=false");
	}

	static void writeEnv(Path root, String values) throws IOException {
		List<String> lines = new ArrayList<>();
		for (String line : Files.readAllLines(REPO.resolve("deployment/env.prod.example"))) {
			if (!line.startsWith("TOPEND_DB_") && !line.startsWith("MONGO_ROOT_PASSWORD=")) {
				lines.add(line);
			}
		}
		lines.add("MONGO_ROOT_PASSWORD=" + ROOT_PASSWORD);
		lines.add("TOPEND_DB_PASSWORD=" + PASSWORD);
		lines.add(values);
		Files.writeString(root.resolve(".env.prod"), String.join("\n", lines) + "\n");
	}

	static void executable(Path file, String content) throws IOException {
		Files.writeString(file, content);
		assertThat(file.toFile().setExecutable(true)).isTrue();
	}

	static String realDocker() {
		return Stream.of(System.getenv("PATH").split(":"))
			.map(folder -> Path.of(folder, "docker"))
			.filter(Files::isExecutable)
			.findFirst()
			.orElseThrow()
			.toString();
	}

	static Process start(Path root, String... command) throws IOException {
		List<String> line = new ArrayList<>(List.of(command));
		Path fake = base.resolve("bin").resolve(command[0]);
		if (Files.exists(fake)) {
			line.set(0, fake.toString());
		}
		ProcessBuilder builder = new ProcessBuilder(line).redirectErrorStream(true)
			.redirectInput(Path.of("/dev/null").toFile())
			.redirectOutput(Files.createTempFile(base, "output", ".txt").toFile());
		builder.environment()
			.putAll(Map.of("PATH", base.resolve("bin") + ":" + System.getenv("PATH"), "REAL_DOCKER", realDocker(),
					"COMPOSE", base.resolve("compose").toString(), "REPO", REPO.toString(), "TOPEND_ROOT",
					root.toString(), "TOPEND_ENV_FILE", root.resolve(".env.prod").toString(), "AS_TOPEND", AS_TOPEND,
					"WORD", WORD));
		Process process = builder.start();
		OUTPUTS.put(process.pid(), builder.redirectOutput().file().toPath());
		return process;
	}

	static Result finish(Process process) throws Exception {
		Path output = OUTPUTS.get(process.pid());
		if (!process.waitFor(5, TimeUnit.MINUTES)) {
			killTree(process);
			throw new AssertionError("did not end: " + Files.readString(output));
		}
		return new Result(process.exitValue(), Files.readString(output).strip());
	}

	static Result ok(Result result) {
		assertThat(result.exit()).as(result.output()).isZero();
		return result;
	}

	static String inContainer(Path folder, String command) throws Exception {
		return ok(finish(start(folder, "docker", "run", "--rm", "--network", "none", "--user", "0:0", "-v",
				folder + ":/folder", "--entrypoint", "/bin/sh", PLAIN, "-ec", command)))
			.output();
	}

	static String eval(Path root, String js) throws Exception {
		return ok(finish(start(root, "docker", "exec", MONGO, "mongosh", "--quiet", "--nodb", "--eval",
				AS_TOPEND + js)))
			.output();
	}

	/** Ready once the image has replaced its own process: before that a temporary database answers. */
	static void waitForMongo(Path root) throws Exception {
		long end = System.nanoTime() + Duration.ofMinutes(2).toNanos();
		while (true) {
			Result process = finish(start(root, "docker", "exec", MONGO, "sh", "-c",
					"tr '\\0' ' ' < /proc/1/cmdline"));
			if (process.output().startsWith("mongod ")
					&& finish(start(root, "docker", "exec", MONGO, "mongosh", "--quiet", "--nodb", "--eval",
							AS_TOPEND + "t.runCommand({ping: 1})"))
						.exit() == 0) {
				return;
			}
			assertThat(System.nanoTime()).as("waiting for the database: %s", process.output()).isLessThan(end);
			Thread.sleep(500);
		}
	}

}
