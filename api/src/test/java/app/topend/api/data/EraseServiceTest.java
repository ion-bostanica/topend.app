package app.topend.api.data;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Date;
import java.util.EnumMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.adapter.in.web.EraseController;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.DataService;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.in.EraseUseCase.Erased;
import app.topend.api.data.application.port.in.EraseUseCase.Open;
import app.topend.api.data.application.port.in.EraseUseCase.Progress;
import app.topend.api.data.application.port.out.BackupEraser;
import app.topend.api.data.application.port.out.EraseLedger;
import app.topend.api.data.application.port.out.EraseLedger.State;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.data.application.port.out.ErasedRecords;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Live;
import app.topend.api.nutrition.adapter.out.mongo.MongoMealStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoPhotoStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProfileStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProposalStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoSettingsStore;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import org.bson.Document;
import org.bson.RawBsonDocument;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Erase, undo and deletion for good over the real stores and a real database (R105, R106). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoMealStore.class, MongoProposalStore.class, MongoPhotoStore.class,
		MongoProfileStore.class, MongoSettingsStore.class, MongoEraseLedger.class, MongoErasedRecords.class })
@ExtendWith(OutputCaptureExtension.class)
class EraseServiceTest {

	static final String OWNER = "owner-sub";

	static final Set<String> MEAL_COLLECTIONS = Set.of("meals", "meal_versions", "proposals", "photos");

	static final Set<String> TARGET_COLLECTIONS = Set.of("profile_versions", "target_settings");

	/** The calls after which a stopped service can leave a move half done. */
	static final Set<String> WRITES = Set.of("save", "change", "copyAside", "removeLive", "bringBack", "dropCopy",
			"deleteAside", "replaceBackups", "beforeErase", "afterUndo");

	/** Later than the photos, which the store stamps with the system's clock. */
	private final Instant start = Instant.now().plusSeconds(3600).truncatedTo(ChronoUnit.MILLIS);

	private final JsonMapper json = JsonMapper.builder().build();

	private Instant now = this.start;

	private int writesUntilStop = -1;

	private final Map<String, Mono<?>> before = new TreeMap<>();

	@Autowired
	MongoMealStore meals;

	@Autowired
	MongoProposalStore proposals;

	@Autowired
	MongoPhotoStore photos;

	@Autowired
	MongoProfileStore profiles;

	@Autowired
	MongoSettingsStore settings;

	@Autowired
	MongoEraseLedger ledger;

	@Autowired
	MongoErasedRecords records;

	@Autowired
	ReactiveMongoTemplate mongo;

	@TempDir
	Path markers;

	private EraseService service;

	private final List<String> heard = new ArrayList<>();

	private Map<String, Set<String>> saved;

	@BeforeEach
	void twoMealsAnEditAPhotoAndTargets() {
		this.service = service(this.markers, Duration.ofSeconds(20));
		reset();
	}

	private void reset() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.concatMap(name -> this.mongo.remove(new Query(), name))
			.blockLast();
		this.now = this.start;
		this.heard.clear();
		String photo = this.photos.save(new byte[] { 1, 2, 3 }).block();
		Meal lasagne = eat("meal-1", "lasagne", 800, photo);
		this.meals.save(lasagne.correct(this.now, dish("lasagne", 700), lasagne.totals(), OWNER, this.now.plusSeconds(5)))
			.block();
		eat("meal-2", "porridge", 350, null);
		weigh("profile-1", 81.5);
		this.settings
			.save(TargetSettings.DEFAULTS.apply(new TargetSettings.Change(1.3, null, null, null, null, null, null, null),
					"settings-1", LocalDate.of(2026, 12, 21), OWNER, this.now))
			.block();
		this.saved = live();
		pass(Duration.ofMinutes(1));
	}

	private static List<ConsumptionProposal.Item> dish(String name, double kcal) {
		return List.of(new ConsumptionProposal.Item(name, 1L, 200, "g", false, kcal,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(1, 0, 0, 0),
						new ConsumptionProposal.Carbs(40, 0, 1, 39), 5),
				List.of(), 0.9));
	}

	private MealProposal propose(String id, String name, double kcal, String photo) {
		List<ConsumptionProposal.Item> items = dish(name, kcal);
		return this.proposals
			.save(new MealProposal(id, MealProposal.Source.typed, "anthropic", "model", 4200, 9000,
					MealProposal.Status.unconfirmed, items, Meal.Totals.of(items), 0.8, photo, name, OWNER, this.now,
					this.now))
			.block();
	}

	private Meal eat(String id, String name, double kcal, String photo) {
		MealProposal proposal = propose(id, name, kcal, photo);
		Meal meal = this.meals.save(Meal.confirm(id, proposal, this.now, proposal.items(), OWNER, this.now)).block();
		this.proposals.save(proposal.withStatus(MealProposal.Status.confirmed)).block();
		return meal;
	}

	private void weigh(String id, double kg) {
		this.profiles
			.save(new Profile(id, 180, LocalDate.of(1996, 12, 1), Profile.Sex.male, kg, LocalDate.of(2026, 12, 20),
					"Europe/London", OWNER, this.now))
			.block();
	}

	private void pass(Duration time) {
		this.now = this.now.plus(time);
	}

	private List<Records> stores() {
		return List.of(this.meals, this.proposals, this.photos, this.profiles, this.settings);
	}

	private EraseService service(Path markerFolder, Duration patience) {
		return service(stores(), markerFolder, patience);
	}

	private EraseService service(List<Records> stores, Path markerFolder, Duration patience) {
		return service(stores, List.of(), markerFolder, patience);
	}

	private EraseService service(List<Records> stores, List<EraseSteps> steps, Path markerFolder, Duration patience) {
		return new EraseService(stores, steps, stoppable(EraseLedger.class, this.ledger),
				stoppable(ErasedRecords.class, this.records),
				stoppable(BackupEraser.class, new MarkerBackupEraser(markerFolder.toString())), new Clock() {
					@Override
					public ZoneId getZone() {
						return ZoneOffset.UTC;
					}

					@Override
					public Clock withZone(ZoneId zone) {
						return this;
					}

					@Override
					public Instant instant() {
						return EraseServiceTest.this.now;
					}
				}, patience);
	}

	private <T> T stoppable(Class<T> port, T real) {
		return port.cast(Proxy.newProxyInstance(port.getClassLoader(), new Class<?>[] { port }, (proxy, method, args) -> {
			Object answer;
			try {
				answer = method.invoke(real, args);
			}
			catch (InvocationTargetException failed) {
				throw failed.getCause();
			}
			return WRITES.contains(method.getName()) ? stoppable(method.getName(), (Mono<?>) answer) : answer;
		}));
	}

	private Mono<?> stoppable(String name, Mono<?> write) {
		return Mono.defer(() -> {
			if (this.writesUntilStop == 0) {
				return Mono.error(new IllegalStateException("stopped"));
			}
			this.writesUntilStop--;
			Mono<?> first = this.before.remove(name);
			return first == null ? write : first.then(write);
		});
	}

	private Map<String, Set<String>> documents(boolean aside) {
		Map<String, Set<String>> found = new TreeMap<>();
		Stream.concat(MEAL_COLLECTIONS.stream(), TARGET_COLLECTIONS.stream()).forEach(collection -> {
			List<RawBsonDocument> documents = this.mongo.getCollection((aside ? "erased_" : "") + collection)
				.flatMapMany(raw -> raw.withDocumentClass(RawBsonDocument.class).find())
				.collectList()
				.block();
			if (!documents.isEmpty()) {
				found.put(collection, new TreeSet<>(documents.stream()
					.map(document -> hex(aside ? (RawBsonDocument) document.getDocument("doc") : document))
					.toList()));
				assertThat(found.get(collection)).as("documents twice in " + collection).hasSameSizeAs(documents);
			}
		});
		return found;
	}

	private static String hex(RawBsonDocument document) {
		ByteBuffer bytes = document.getByteBuffer().asNIO();
		byte[] copy = new byte[bytes.remaining()];
		bytes.get(copy);
		return HexFormat.of().formatHex(copy);
	}

	private Map<String, Set<String>> live() {
		return documents(false);
	}

	private Map<String, Set<String>> aside() {
		return documents(true);
	}

	private static Map<String, Set<String>> only(Map<String, Set<String>> documents, Set<String> collections) {
		Map<String, Set<String>> found = new TreeMap<>(documents);
		found.keySet().retainAll(collections);
		return found;
	}

	private String erase(Part part) {
		Erased erased = this.service.erase(part, OWNER).block();
		assertThat(erased.progress()).isEqualTo(Progress.done);
		pass(Duration.ofMinutes(1));
		return erased.erase().id();
	}

	private void undo(String id) {
		assertThat(this.service.undo(id).block()).isEqualTo(Progress.done);
		pass(Duration.ofMinutes(1));
	}

	private State state(String id) {
		return this.ledger.find(id).block().state();
	}

	private long markerFiles() {
		try (Stream<Path> files = Files.list(this.markers)) {
			return files.count();
		}
		catch (IOException failed) {
			throw new java.io.UncheckedIOException(failed);
		}
	}

	@Test
	void anEraseStoppedAnywhereIsFinishedByTheNextRun() {
		boolean stopped = true;
		for (int writes = 0; stopped; writes++) {
			reset();
			this.writesUntilStop = writes;
			Mono<Erased> erase = this.service.erase(Part.meals, OWNER);
			if (writes == 0) {
				assertThatThrownBy(erase::block).hasMessage("stopped");
				assertThat(live()).isEqualTo(this.saved);
				continue;
			}
			stopped = erase.block().progress() == Progress.goesOnByItself;
			this.writesUntilStop = -1;
			pass(Duration.ofMinutes(1));
			eat("later", "soup", 200, null);

			this.service.goOn().block();

			String id = this.service.open().single().block().id();
			assertThat(state(id)).isEqualTo(State.waiting);
			assertThat(aside()).as("stopped after %d writes", writes).isEqualTo(only(this.saved, MEAL_COLLECTIONS));
			assertThat(this.meals.findAllLive().map(Meal::id).collectList().block()).containsExactly("later");
			assertThat(only(live(), TARGET_COLLECTIONS)).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
		}
	}

	@Test
	void anUndoStoppedAnywhereIsFinishedByTheNextRun() {
		boolean stopped = true;
		for (int writes = 0; stopped; writes++) {
			reset();
			String id = erase(Part.all);
			this.writesUntilStop = writes;
			Mono<Progress> undo = this.service.undo(id);
			if (writes == 0) {
				assertThatThrownBy(undo::block).hasMessage("stopped");
				assertThat(state(id)).isEqualTo(State.waiting);
				this.writesUntilStop = -1;
				continue;
			}
			stopped = undo.block() == Progress.goesOnByItself;
			this.writesUntilStop = -1;

			this.service.goOn().block();

			assertThat(state(id)).isEqualTo(State.undone);
			assertThat(live()).as("stopped after %d writes", writes).isEqualTo(this.saved);
			assertThat(aside()).isEmpty();
		}
	}

	@Test
	void aDeletionStoppedAnywhereIsFinishedByTheNextRun() {
		boolean stopped = true;
		for (int writes = 0; stopped; writes++) {
			reset();
			String id = erase(Part.meals);
			long markersBefore = markerFiles();
			this.writesUntilStop = writes;
			Mono<Progress> deletion = this.service.deleteNow(id);
			if (writes == 0) {
				assertThatThrownBy(deletion::block).hasMessage("stopped");
				assertThat(aside()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));
				this.writesUntilStop = -1;
				continue;
			}
			stopped = deletion.block() == Progress.goesOnByItself;
			this.writesUntilStop = -1;

			this.service.goOn().block();

			assertThat(state(id)).isEqualTo(State.deleted);
			assertThat(aside()).as("stopped after %d writes", writes).isEmpty();
			assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
			assertThat(markerFiles()).isGreaterThan(markersBefore);
		}
	}

	@Test
	void eachPartIsGoneFromListsTotalsAndExportAndTheOthersStay() throws IOException {
		Erased meals = this.service.erase(Part.meals, OWNER).block();

		assertThat(meals.counts()).isEqualTo(Map.of("meals", 2L, "mealVersions", 3L, "proposals", 2L, "photos", 1L));
		assertThat(meals.erase().erasedAt()).isEqualTo(this.now);
		assertThat(meals.erase().deleteAt()).isEqualTo(this.now.plus(Duration.ofDays(7)));
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
		assertThat(this.meals.findAllLive().collectList().block()).isEmpty();
		assertThat(this.meals.findLive(this.start.minusSeconds(9), this.now).collectList().block()).isEmpty();
		Map<String, String> zip = export();
		assertThat(zip).containsOnlyKeys("meals.json", "mealVersions.json", "proposals.json", "profile.json",
				"settings.json");
		assertThat(List.of(zip.get("meals.json"), zip.get("mealVersions.json"), zip.get("proposals.json")))
			.containsOnly("[]");
		assertThat(zip.get("profile.json")).contains("81.5");

		reset();
		assertThat(this.service.erase(Part.targets, OWNER).block().counts())
			.isEqualTo(Map.of("profile", 1L, "settings", 1L));
		assertThat(live()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));

		reset();
		assertThat(this.service.erase(Part.care, OWNER).block().counts()).isEmpty();
		assertThat(live()).isEqualTo(this.saved);

		reset();
		assertThat(this.service.erase(Part.all, OWNER).block().counts()).hasSize(6);
		assertThat(live()).isEmpty();
		assertThat(export().values()).containsOnly("[]");
		assertThat(markerFiles()).isZero();
	}

	private Map<String, String> export() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		new DataService(stores(), this.json).export(out);
		Map<String, String> entries = new TreeMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				entries.put(entry.getName(), new String(zip.readAllBytes()));
			}
		}
		return entries;
	}

	@Test
	void undoBringsEveryDocumentBackAndKeepsWhatWasAddedSince() {
		String id = erase(Part.all);
		eat("meal-3", "soup", 200, null);
		Map<String, Set<String>> added = live();

		undo(id);

		Map<String, Set<String>> both = new TreeMap<>();
		Stream.of(this.saved, added)
			.forEach(documents -> documents.forEach((collection, each) -> both
				.computeIfAbsent(collection, name -> new TreeSet<>())
				.addAll(each)));
		assertThat(live()).isEqualTo(both);
		assertThat(aside()).isEmpty();
	}

	@Test
	void aMealLiveAgainUnderTheSameIdKeepsTheLaterVersion() {
		String id = erase(Part.meals);
		eat("meal-2", "porridge with honey", 420, null);

		undo(id);

		assertThat(this.meals.findById("meal-2").block().totals().kcal()).isEqualTo(420);
		assertThat(this.meals.findById("meal-1").block().totals().kcal()).isEqualTo(700);
	}

	@Test
	void bodyDataSavedAfterTheEraseStillCountsAndTheEarlierIsInTheHistory() {
		String id = erase(Part.targets);
		weigh("profile-2", 79);

		undo(id);

		assertThat(this.profiles.latest().block().weightKg()).isEqualTo(79);
		assertThat(this.profiles.history().map(Profile::weightKg).collectList().block()).containsExactly(81.5, 79.0);
	}

	@Test
	void theSameMealInTwoErasesComesBackFromEach() {
		for (boolean firstUndoneFirst : List.of(true, false)) {
			reset();
			String first = erase(Part.meals);
			eat("meal-2", "porridge with honey", 420, null);
			String second = erase(Part.meals);

			undo(firstUndoneFirst ? first : second);
			assertThat(this.meals.findById("meal-2").block().totals().kcal()).isEqualTo(firstUndoneFirst ? 350 : 420);

			undo(firstUndoneFirst ? second : first);
			assertThat(this.meals.findById("meal-2").block().totals().kcal()).isEqualTo(420);
			assertThat(this.meals.findById("meal-1").block().totals().kcal()).isEqualTo(700);
			assertThat(aside()).isEmpty();
		}
	}

	@Test
	void anEraseAskedForDuringAnUndoStartsAfterItAndADueDeletionDoesNothing() {
		String first = erase(Part.meals);
		pass(Duration.ofDays(8));
		Sinks.Empty<Void> held = Sinks.empty();
		Sinks.Empty<Void> reached = Sinks.empty();
		this.before.put("bringBack", held.asMono().doOnSubscribe(waiting -> reached.tryEmitEmpty()));

		CompletableFuture<Progress> undo = this.service.undo(first).toFuture();
		reached.asMono().block(Duration.ofSeconds(10));
		assertThatThrownBy(() -> this.service.deleteNow(first).block()).isInstanceOf(EraseUseCase.GoesTheOtherWay.class);
		pass(Duration.ofSeconds(1));
		CompletableFuture<Void> due = this.service.goOn().toFuture();
		CompletableFuture<Erased> second = this.service.erase(Part.meals, OWNER).toFuture();
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
		held.tryEmitEmpty();

		assertThat(undo.join()).isEqualTo(Progress.done);
		assertThat(second.join().progress()).isEqualTo(Progress.done);
		due.join();
		assertThat(state(first)).isEqualTo(State.undone);
		assertThat(state(second.join().erase().id())).isEqualTo(State.waiting);
		assertThat(aside()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
		assertThat(markerFiles()).isZero();
	}

	@Test
	void aMealConfirmedDuringTheEraseLeavesNoEarlierProposalBehind() {
		MealProposal inFlight = propose("meal-3", "soup", 200, null);
		pass(Duration.ofMinutes(1));

		erase(Part.meals);
		this.proposals.save(inFlight.withStatus(MealProposal.Status.confirmed)).block();
		assertThat(live()).doesNotContainKey("proposals");

		MealProposal next = propose("meal-4", "stew", 300, null);
		pass(Duration.ofMinutes(1));
		this.before.put("removeLive", Mono.defer(
				() -> this.proposals.save(next.withStatus(MealProposal.Status.confirmed))));
		String id = erase(Part.meals);
		assertThat(live()).doesNotContainKey("proposals");
		undo(id);
		assertThat(this.proposals.findById("meal-4").block().status()).isEqualTo(MealProposal.Status.confirmed);
	}

	@Test
	void aMealChangedAfterTheInstantIsNotMoved() {
		Meal porridge = this.meals.findById("meal-2").block();
		this.before.put("copyAside", Mono.defer(() -> this.meals.save(porridge.correct(this.now, dish("porridge", 500),
				porridge.totals(), OWNER, this.now.plusSeconds(1)))));

		String id = erase(Part.meals);

		assertThat(this.meals.findAllLive().map(meal -> meal.totals().kcal()).collectList().block())
			.containsExactly(500.0);
		assertThat(aside().get("meals")).hasSize(1);
		undo(id);
		assertThat(this.meals.findById("meal-2").block().totals().kcal()).isEqualTo(500);
	}

	@Test
	void mealsThenEverythingAreUndoneEachAlone() {
		String meals = erase(Part.meals);
		String everything = erase(Part.all);

		undo(everything);
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));

		undo(meals);
		assertThat(live()).isEqualTo(this.saved);
	}

	@Test
	void theDeadlineDeletesAtItsSecondAndNotOneBefore() {
		Instant erasedAt = this.now;
		String id = erase(Part.meals);

		this.now = erasedAt.plus(Duration.ofDays(7)).minusSeconds(1);
		this.service.goOn().block();
		assertThat(state(id)).isEqualTo(State.waiting);
		assertThat(aside()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));
		assertThat(markerFiles()).isZero();

		this.now = erasedAt.plus(Duration.ofDays(7));
		service(this.markers, Duration.ofSeconds(20)).goOn().block();
		assertThat(state(id)).isEqualTo(State.deleted);
		assertThat(aside()).isEmpty();
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
		assertThat(markerFiles()).isEqualTo(1);
	}

	@Test
	void deleteNowNeedsTheBackupsAndCanBeRepeated() {
		String id = erase(Part.meals);
		EraseService withoutFolder = service(this.markers.resolve("missing"), Duration.ofSeconds(20));

		assertThatThrownBy(() -> withoutFolder.deleteNow(id).block())
			.isInstanceOf(EraseUseCase.BackupsNotReplaced.class);
		assertThat(state(id)).isEqualTo(State.waiting);
		assertThat(aside()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));

		assertThat(this.service.deleteNow(id).block()).isEqualTo(Progress.done);
		assertThat(this.service.deleteNow(id).block()).isEqualTo(Progress.done);
		assertThat(aside()).isEmpty();
		assertThat(markerFiles()).isEqualTo(1);
	}

	@Test
	void aFinishedEraseRefusesTheOtherWayAndKeepsNoContent() {
		String deleted = erase(Part.meals);
		this.service.deleteNow(deleted).block();
		String undone = erase(Part.targets);
		undo(undone);
		List<Document> before = this.mongo.findAll(Document.class, "erases").collectList().block();

		assertThatThrownBy(() -> this.service.undo(deleted).block()).isInstanceOf(EraseUseCase.AlreadyDeleted.class);
		assertThatThrownBy(() -> this.service.deleteNow(undone).block())
			.isInstanceOf(EraseUseCase.GoesTheOtherWay.class);
		assertThatThrownBy(() -> this.service.undo("unknown").block()).isInstanceOf(EraseUseCase.UnknownErase.class);
		assertThatThrownBy(() -> this.service.deleteNow("unknown").block())
			.isInstanceOf(EraseUseCase.UnknownErase.class);
		assertThat(this.service.undo(undone).block()).isEqualTo(Progress.done);

		assertThat(this.mongo.findAll(Document.class, "erases").collectList().block()).isEqualTo(before)
			.allSatisfy(erase -> assertThat(erase.keySet()).containsExactlyInAnyOrder("_id", "part", "erasedAt",
					"deleteAt", "state", "since", "_class"));
		assertThat(this.service.open().collectList().block()).isEmpty();
	}

	@Test
	void addedTellsWhatIsLiveSinceInThePart() {
		String meals = erase(Part.meals);
		assertThat(added(meals)).isEqualTo(Live.NOTHING);
		eat("meal-3", "soup", 200, null);
		eat("meal-4", "stew", 300, null);
		assertThat(added(meals)).isEqualTo(Live.ofMeals(2));

		String targets = erase(Part.targets);
		assertThat(added(targets)).isEqualTo(Live.NOTHING);
		weigh("profile-2", 79);
		assertThat(added(targets)).isEqualTo(Live.ofBodyData(true));

		Records plans = new Records() {
			@Override
			public Part part() {
				return Part.care;
			}

			@Override
			public List<Kind> kinds() {
				return List.of();
			}

			@Override
			public Mono<Live> live() {
				return Mono.just(Live.ofPlans(List.of("Vitamin D")));
			}
		};
		List<Records> withPlans = Stream.concat(stores().stream(), Stream.of(plans)).toList();
		EraseService withCare = service(withPlans, this.markers, Duration.ofSeconds(20));
		withCare.erase(Part.all, OWNER).block();
		eat("meal-5", "rice", 260, null);
		assertThat(withCare.open().filter(open -> open.part() == Part.all).single().block().added())
			.isEqualTo(new Live(List.of("Vitamin D"), false, 1, 0, List.of(), List.of(), 0, 0));
	}

	private Live added(String id) {
		return this.service.open().filter(open -> open.id().equals(id)).map(Open::added).single().block();
	}

	/** A feature that saves nights by itself, as {@code data} sees it. */
	private Records nights() {
		return new Records() {
			@Override
			public Part part() {
				return Part.sleep;
			}

			@Override
			public List<Kind> kinds() {
				return List.of(new Kind("nights", "nights", List.of("savedAt"),
						EraseServiceTest.this.mongo.findAll(Document.class, "nights"), Mono.just(0L)));
			}

			@Override
			public Mono<Live> live() {
				return EraseServiceTest.this.mongo.count(new Query(), "nights").map(Live::ofDays);
			}
		};
	}

	private Mono<Void> sleep(String night) {
		return Mono.defer(() -> this.mongo.insert(new Document("_id", night).append("savedAt", Date.from(this.now)),
				"nights"))
			.then();
	}

	private List<String> liveNights() {
		return this.mongo.findAll(Document.class, "nights").map(night -> night.getString("_id")).sort().collectList()
			.block();
	}

	private EraseService withSleep() {
		EraseSteps steps = stoppable(EraseSteps.class, new EraseSteps() {
			@Override
			public Part part() {
				return Part.sleep;
			}

			@Override
			public Mono<Void> beforeErase(Part asked) {
				return Mono.fromRunnable(() -> EraseServiceTest.this.heard.add("before " + asked));
			}

			@Override
			public Mono<Void> afterUndo(Instant erasedAt) {
				return Mono
					.zip(EraseServiceTest.this.mongo.count(new Query(), "nights"),
							EraseServiceTest.this.ledger.open().next())
					.doOnNext(now -> EraseServiceTest.this.heard
						.add("after " + erasedAt + " nights=" + now.getT1() + " " + now.getT2().state()))
					.then();
			}
		});
		return service(Stream.concat(stores().stream(), Stream.of(nights())).toList(), List.of(steps), this.markers,
				Duration.ofSeconds(20));
	}

	@Test
	void sleepErasesNothingWhileNoFeatureKeepsIt() {
		Erased erased = this.service.erase(Part.sleep, OWNER).block();

		assertThat(erased.progress()).isEqualTo(Progress.done);
		assertThat(erased.counts()).isEmpty();
		assertThat(live()).isEqualTo(this.saved);
	}

	@Test
	void aFeatureHearsOnlyOfErasesThatCoverItsPartAndWhichOneWasAsked() {
		this.service = withSleep();
		erase(Part.meals);
		erase(Part.targets);
		String care = erase(Part.care);
		undo(care);
		assertThat(this.heard).isEmpty();

		erase(Part.sleep);
		erase(Part.all);
		assertThat(this.heard).containsExactly("before sleep", "before all");
	}

	@Test
	void aRecordSavedWhileTheFeatureStopsIsSetAsideWithTheOthers() {
		this.service = withSleep();
		sleep("night-1").block();
		pass(Duration.ofMinutes(1));
		this.before.put("beforeErase", Mono.defer(() -> {
			pass(Duration.ofSeconds(30));
			return sleep("night-2");
		}));

		Erased erased = this.service.erase(Part.sleep, OWNER).block();

		assertThat(erased.counts()).isEqualTo(Map.of("nights", 2L));
		assertThat(erased.erase().erasedAt()).isEqualTo(this.now);
		assertThat(liveNights()).isEmpty();
		assertThat(live()).isEqualTo(this.saved);
	}

	@Test
	void whenTheFeatureCannotStopNothingIsErased() {
		this.service = withSleep();
		sleep("night-1").block();
		pass(Duration.ofMinutes(1));

		for (Part part : List.of(Part.sleep, Part.all)) {
			this.before.put("beforeErase", Mono.error(new IllegalStateException("cannot stop")));
			assertThatThrownBy(() -> this.service.erase(part, OWNER).block()).hasMessage("cannot stop");
		}

		assertThat(this.mongo.findAll(Document.class, "erases").collectList().block()).isEmpty();
		assertThat(liveNights()).containsExactly("night-1");
		assertThat(live()).isEqualTo(this.saved);
		assertThat(aside()).isEmpty();
	}

	@Test
	void anEraseThatGoesOnDoesNotStopTheFeatureAgain() {
		this.service = withSleep();
		sleep("night-1").block();
		pass(Duration.ofMinutes(1));
		this.before.put("removeLive", Mono.error(new IllegalStateException("stopped")));
		Erased erased = this.service.erase(Part.sleep, OWNER).block();
		assertThat(erased.progress()).isEqualTo(Progress.goesOnByItself);
		assertThat(liveNights()).containsExactly("night-1");

		this.service.goOn().block();

		assertThat(state(erased.erase().id())).isEqualTo(State.waiting);
		assertThat(liveNights()).isEmpty();
		assertThat(this.heard).containsExactly("before sleep");
	}

	@Test
	void theFeatureHearsOfAnUndoOnceAndAgainWhenItStoppedBeforeItsEnd() {
		this.service = withSleep();
		sleep("night-1").block();
		sleep("night-2").block();
		pass(Duration.ofMinutes(1));
		Instant erasedAt = this.now;
		String after = "after " + erasedAt + " nights=2 undoing";
		String id = erase(Part.all);
		this.heard.clear();

		undo(id);
		assertThat(this.service.undo(id).block()).isEqualTo(Progress.done);
		this.service.goOn().block();
		assertThat(this.heard).containsExactly(after);

		erasedAt = this.now;
		after = "after " + erasedAt + " nights=2 undoing";
		String second = erase(Part.sleep);
		this.heard.clear();
		this.before.put("afterUndo", Mono.error(new IllegalStateException("stopped")));
		assertThat(this.service.undo(second).block()).isEqualTo(Progress.goesOnByItself);
		assertThat(state(second)).isEqualTo(State.undoing);
		assertThat(this.heard).isEmpty();
		this.before.put("change", Mono.error(new IllegalStateException("stopped")));
		this.service.goOn().block();
		assertThat(state(second)).isEqualTo(State.undoing);
		this.service.goOn().block();

		assertThat(state(second)).isEqualTo(State.undone);
		assertThat(this.heard).containsExactly(after, after);
		assertThat(liveNights()).containsExactly("night-1", "night-2");
	}

	@Test
	void addedCountsTheDaysThatLiveSinceForSleepAndForEverything() {
		this.service = withSleep();
		sleep("night-1").block();
		pass(Duration.ofMinutes(1));
		Map<Part, String> erases = new EnumMap<>(Part.class);
		for (Part part : Part.values()) {
			erases.put(part, erase(part));
		}
		assertThat(added(erases.get(Part.sleep))).isEqualTo(Live.NOTHING);

		sleep("night-2").block();
		sleep("night-3").block();

		erases.forEach((part, id) -> assertThat(added(id).days()).as(part.name())
			.isEqualTo(part.covers(Part.sleep) ? 2 : 0));
	}

	@Test
	void anEraseSavedBeforeSleepWasAPartIsReadUndoneAndDeleted() {
		this.service = withSleep();
		for (Part part : List.of(Part.meals, Part.all)) {
			for (boolean undone : List.of(true, false)) {
				reset();
				insertEarlierErase(part);

				Open open = this.service.open().single().block();
				assertThat(open.part()).isEqualTo(part);
				assertThat(open.state()).isEqualTo(State.waiting);
				if (undone) {
					undo("earlier");
					assertThat(this.meals.findById("meal-1").block()).isNotNull();
				}
				else {
					assertThat(this.service.deleteNow("earlier").block()).isEqualTo(Progress.done);
					assertThat(this.meals.findById("meal-1").block()).isNull();
				}
				assertThat(state("earlier")).isEqualTo(undone ? State.undone : State.deleted);
				assertThat(aside()).isEmpty();
			}
		}
	}

	/** The documents as the service before this part wrote them. */
	private void insertEarlierErase(Part part) {
		Date asked = Date.from(this.now);
		this.mongo
			.insert(new Document("_id", "earlier").append("part", part.name())
				.append("erasedAt", asked)
				.append("deleteAt", Date.from(this.now.plus(Duration.ofDays(7))))
				.append("state", "waiting")
				.append("since", asked)
				.append("author", OWNER)
				.append("_class", EraseLedger.Erase.class.getName()), "erases")
			.block();
		Document meal = this.mongo.findById("meal-1", Document.class, "meals").block();
		this.mongo
			.insert(new Document("_id", new Document("erase", "earlier").append("id", "meal-1")).append("doc", meal),
					"erased_meals")
			.block();
		this.mongo.remove(Query.query(Criteria.where("_id").is("meal-1")), "meals").block();
	}

	@Test
	void aRequestAnswersWhenItsMoveTakesLongAndTheMoveEnds() {
		EraseService impatient = service(this.markers, Duration.ofMillis(50));
		Sinks.Empty<Void> held = Sinks.empty();
		this.before.put("copyAside", held.asMono());

		Erased erased = impatient.erase(Part.meals, OWNER).block();
		assertThat(erased.progress()).isEqualTo(Progress.goesOnByItself);
		held.tryEmitEmpty();
		impatient.goOn().block();

		assertThat(state(erased.erase().id())).isEqualTo(State.waiting);
		assertThat(aside()).isEqualTo(only(this.saved, MEAL_COLLECTIONS));
	}

	@Test
	void anEraseWhoseCallerLeftStillEnds() {
		Sinks.Empty<Void> held = Sinks.empty();
		Sinks.Empty<Void> reached = Sinks.empty();
		this.before.put("copyAside", held.asMono().doOnSubscribe(waiting -> reached.tryEmitEmpty()));

		reactor.core.Disposable caller = this.service.erase(Part.meals, OWNER).subscribe();
		reached.asMono().block(Duration.ofSeconds(10));
		caller.dispose();
		held.tryEmitEmpty();
		this.service.goOn().block();

		assertThat(this.service.open().single().block().state()).isEqualTo(State.waiting);
		assertThat(live()).isEqualTo(only(this.saved, TARGET_COLLECTIONS));
	}

	@Test
	void theLogsNameThePartAndTheCountAndNoRecordValue(CapturedOutput logs) {
		String id = erase(Part.all);
		undo(id);
		this.writesUntilStop = 5;
		this.service.erase(Part.all, OWNER).block();
		this.writesUntilStop = -1;
		this.service.goOn().block();
		this.service.deleteNow(this.service.open().single().block().id()).block();

		assertThat(logs.getAll()).contains("Erased part=all records=10", "Undone part=all records=10",
				"Stopped part=all state=erasing", "Deleted for good part=all records=10")
			.doesNotContain("lasagne", "porridge", OWNER, "81.5", "1996", "Europe/London", "meal-1");
	}

	@Test
	void theListHasTheFieldsOfTheFixtureTheBrowserTestsAnswerFrom() throws IOException {
		erase(Part.meals);
		byte[] body = WebTestClient.bindToController(new EraseController(this.service))
			.build()
			.get()
			.uri("/data/erases")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.returnResult()
			.getResponseBody();
		JsonNode real = this.json.readTree(body);
		JsonNode fixture = this.json.readTree(Files.readAllBytes(Path.of("../web/tests/fixtures/erases.json")));

		assertThat(real).hasSize(1);
		assertThat(fixture).isNotEmpty();
		for (JsonNode each : fixture) {
			assertThat(shape(each)).isEqualTo(shape(real.get(0)));
		}
	}

	private static Map<String, String> shape(JsonNode node) {
		Map<String, String> fields = new TreeMap<>();
		node.propertyStream().forEach(field -> {
			fields.put(field.getKey(), field.getValue().getNodeType().name());
			if (field.getValue().isObject()) {
				shape(field.getValue()).forEach((name, type) -> fields.put(field.getKey() + "." + name, type));
			}
		});
		if (node.has("erasedAt")) {
			assertThat(Instant.parse(node.get("deleteAt").asString()))
				.isEqualTo(Instant.parse(node.get("erasedAt").asString()).plus(Duration.ofDays(7)));
		}
		return fields;
	}

}
