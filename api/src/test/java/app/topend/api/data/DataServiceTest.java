package app.topend.api.data;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.nutrition.adapter.out.mongo.MongoMealStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoPhotoStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProfileStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProposalStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoSettingsStore;
import app.topend.api.data.application.DataService;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import com.mongodb.client.result.DeleteResult;
import com.mongodb.client.result.UpdateResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentMatchers;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.ReplaceOptions;
import org.springframework.data.mongodb.core.query.Query;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The real stores over a template that keeps its collections in memory. */
@ExtendWith(OutputCaptureExtension.class)
class DataServiceTest {

	static final Instant NOON = Instant.parse("2026-12-22T12:00:00Z");

	static final String OWNER = "owner-sub";

	static final List<String> MEAL_COLLECTIONS = List.of("meals", "meal_versions", "proposals", "photos");

	static final List<String> TARGET_COLLECTIONS = List.of("profile_versions", "target_settings");

	private final Map<String, List<Object>> collections = new LinkedHashMap<>();

	private final JsonMapper json = JsonMapper.builder().build();

	private final ReactiveMongoTemplate mongo = inMemory();

	private final MongoMealStore meals = new MongoMealStore(this.mongo);

	private final MongoProposalStore proposals = new MongoProposalStore(this.mongo);

	private final MongoPhotoStore photos = new MongoPhotoStore(this.mongo);

	private final MongoProfileStore profiles = new MongoProfileStore(this.mongo);

	private final MongoSettingsStore settings = new MongoSettingsStore(this.mongo);

	@TempDir
	Path markers;

	private DataService service;

	private String photoId;

	private Meal corrected;

	private ReactiveMongoTemplate inMemory() {
		ReactiveMongoTemplate template = Mockito.mock(ReactiveMongoTemplate.class);
		BDDMockito.given(template.insert(ArgumentMatchers.<Object>any(), ArgumentMatchers.anyString()))
			.willAnswer(call -> put(call.getArgument(0), call.getArgument(1), false));
		BDDMockito.given(template.save(ArgumentMatchers.<Object>any(), ArgumentMatchers.anyString()))
			.willAnswer(call -> put(call.getArgument(0), call.getArgument(1), true));
		BDDMockito
			.given(template.findById(ArgumentMatchers.any(), ArgumentMatchers.<Class<Object>>any(),
					ArgumentMatchers.anyString()))
			.willAnswer(call -> all(call.getArgument(2)).filter(kept -> id(kept).equals(call.getArgument(0))).next());
		BDDMockito
			.given(template.replace(ArgumentMatchers.any(Query.class), ArgumentMatchers.<Object>any(),
					ArgumentMatchers.any(ReplaceOptions.class), ArgumentMatchers.anyString()))
			.willAnswer(call -> put(call.getArgument(1), call.getArgument(3), true)
				.map(kept -> UpdateResult.acknowledged(1, 1L, null)));
		BDDMockito.given(template.findAll(ArgumentMatchers.<Class<Object>>any(), ArgumentMatchers.anyString()))
			.willAnswer(call -> all(call.getArgument(1)));
		BDDMockito
			.given(template.find(ArgumentMatchers.any(Query.class), ArgumentMatchers.<Class<Object>>any(),
					ArgumentMatchers.anyString()))
			.willAnswer(call -> all(call.getArgument(2)));
		BDDMockito.given(template.remove(ArgumentMatchers.any(Query.class), ArgumentMatchers.anyString()))
			.willAnswer(call -> Mono.fromCallable(() -> {
				List<Object> gone = this.collections.remove(call.<String>getArgument(1));
				return DeleteResult.acknowledged(gone == null ? 0 : gone.size());
			}));
		return template;
	}

	private Flux<Object> all(String collection) {
		return Flux.defer(() -> Flux.fromIterable(List.copyOf(this.collections.getOrDefault(collection, List.of()))));
	}

	private Mono<Object> put(Object saved, String collection, boolean replace) {
		return Mono.fromCallable(() -> {
			List<Object> kept = this.collections.computeIfAbsent(collection, name -> new ArrayList<>());
			if (replace) {
				kept.removeIf(old -> id(old).equals(id(saved)));
			}
			kept.add(saved);
			return saved;
		});
	}

	private String id(Object saved) {
		return this.json.valueToTree(saved).get("id").asString();
	}

	private static List<ConsumptionProposal.Item> dish(String name, double kcal) {
		return List.of(new ConsumptionProposal.Item(name, 1L, 200, "g", false, kcal,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(1, 0, 0, 0),
						new ConsumptionProposal.Carbs(40, 0, 1, 39), 5),
				List.of(), 0.9));
	}

	private Meal eat(String id, MealProposal.Source source, String photo, String words, String name, double kcal) {
		List<ConsumptionProposal.Item> items = dish(name, kcal);
		MealProposal proposal = new MealProposal("proposal-" + id, source, "anthropic", "claude-haiku-4-5", 4200, 9000,
				MealProposal.Status.confirmed, items, Meal.Totals.of(items), 0.8, photo, words, OWNER, NOON, NOON);
		this.proposals.save(proposal).block();
		return this.meals.save(Meal.confirm(id, proposal, NOON, items, OWNER, NOON)).block();
	}

	@BeforeEach
	void twoMealsAnEditAndASettingsChange() {
		this.service = service(this.markers.toString());
		this.photoId = this.photos.save(new byte[] { 1, 2, 3 }).block();
		Meal first = eat("meal-1", MealProposal.Source.photo, this.photoId, null, "lasagne", 800);
		this.corrected = this.meals
			.save(first.correct(NOON, dish("lasagne", 700), first.totals(), OWNER, NOON.plusSeconds(60)))
			.block();
		eat("meal-2", MealProposal.Source.typed, null, "porridge with honey", "porridge", 350);
		this.profiles
			.save(new Profile("profile-1", 180, LocalDate.of(1996, 12, 1), Profile.Sex.male, 81.5,
					LocalDate.of(2026, 12, 20), "Europe/London", OWNER, NOON))
			.block();
		TargetSettings before = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(1.3, null, null, null, null, null, null, null), "settings-1",
				LocalDate.of(2026, 12, 21), OWNER, NOON.minusSeconds(86_400));
		this.settings.save(before).block();
		this.settings
			.save(before.apply(new TargetSettings.Change(null, null, null, null, null, GoalPhase.loseFat, null, null),
					"settings-2", LocalDate.of(2026, 12, 22), OWNER, NOON))
			.block();
	}

	private DataService service(String markerFolder) {
		return new DataService(
				List.of(this.meals, this.proposals, this.photos, this.profiles, this.settings),
				new MarkerBackupEraser(markerFolder), this.json);
	}

	private Map<String, byte[]> export() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		this.service.export(out);
		Map<String, byte[]> entries = new LinkedHashMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				entries.put(entry.getName(), zip.readAllBytes());
			}
		}
		return entries;
	}

	private List<Path> markerFiles() throws IOException {
		try (Stream<Path> files = Files.list(this.markers)) {
			return files.toList();
		}
	}

	@Test
	void exportHoldsEveryRecordWithSourceTimeAndAuthorAndThePhotos() throws IOException {
		Map<String, byte[]> zip = export();

		assertThat(zip).containsOnlyKeys("meals.json", "mealVersions.json", "proposals.json",
				"photos/" + this.photoId + ".jpg", "profile.json", "settings.json");
		assertThat(zip.get("photos/" + this.photoId + ".jpg")).containsExactly(1, 2, 3);

		JsonNode latest = this.json.readTree(zip.get("meals.json"));
		assertThat(latest).hasSize(2);
		JsonNode versions = this.json.readTree(zip.get("mealVersions.json"));
		assertThat(versions).hasSize(3);
		assertThat(versions.valueStream()
			.filter(version -> version.get("mealId").asString().equals("meal-1"))
			.map(version -> version.get("totals").get("kcal").asDouble())).containsExactly(800.0, 700.0);
		assertThat(this.json.readTree(zip.get("proposals.json"))).hasSize(2);
		JsonNode history = this.json.readTree(zip.get("settings.json"));
		assertThat(history.valueStream().map(version -> version.get("goalPhase").asString()))
			.containsExactly("staySteady", "loseFat");
		assertThat(history.get(0).get("savedAt").asString()).isEqualTo("2026-12-21T12:00:00Z");
		JsonNode profile = this.json.readTree(zip.get("profile.json"));
		assertThat(profile.get(0).get("birthDate").asString()).isEqualTo("1996-12-01");
		assertThat(profile.get(0).get("source").asString()).isEqualTo("typed");
		for (String file : List.of("meals.json", "mealVersions.json", "proposals.json", "profile.json",
				"settings.json")) {
			for (JsonNode record : this.json.readTree(zip.get(file))) {
				assertThat(record.get("author").asString()).as(file).isEqualTo(OWNER);
				assertThat(record.has("source")).as(file).isTrue();
				assertThat(record.has("createdAt") || record.has("savedAt")).as(file).isTrue();
			}
		}
	}

	@Test
	void exportWithNoRecordsHoldsEmptyLists() throws IOException {
		this.collections.clear();

		Map<String, byte[]> zip = export();

		assertThat(zip).hasSize(5);
		assertThat(zip.values()).allSatisfy(file -> assertThat(new String(file)).isEqualTo("[]"));
	}

	@Test
	void aStoreThatFailsLeavesNoCompleteZip() {
		BDDMockito.given(this.mongo.findAll(ArgumentMatchers.<Class<Object>>any(), ArgumentMatchers.eq("proposals")))
			.willReturn(Flux.error(new IllegalStateException("gone")));
		boolean[] closed = { false };
		OutputStream out = new ByteArrayOutputStream() {
			@Override
			public void close() {
				closed[0] = true;
			}
		};

		assertThatThrownBy(() -> this.service.export(out)).hasMessageContaining("gone");
		assertThat(closed[0]).isFalse();
	}

	@Test
	void erasingMealsKeepsTargetsAndLeavesOneMarker() throws IOException {
		DataUseCase.Erased erased = this.service.erase(Part.meals).block();

		assertThat(erased.erased())
			.isEqualTo(Map.of("meals", 2L, "mealVersions", 3L, "proposals", 2L, "photos", 1L));
		assertThat(this.collections).containsOnlyKeys(TARGET_COLLECTIONS);
		assertThat(markerFiles()).singleElement()
			.satisfies(marker -> assertThat(marker).hasExtension("marker").isEmptyFile());
	}

	@Test
	void erasingTargetsKeepsMeals() {
		assertThat(this.service.erase(Part.targets).block().erased()).isEqualTo(Map.of("profile", 1L, "settings", 2L));
		assertThat(this.collections).containsOnlyKeys(MEAL_COLLECTIONS);
	}

	@Test
	void erasingCareErasesNothingWhileNoFeatureHasCareRecords() {
		assertThat(this.service.erase(Part.care).block().erased()).isEmpty();
		assertThat(this.collections).hasSize(6);
	}

	@Test
	void erasingAllErasesBothAndEachEraseLeavesItsOwnMarker() throws IOException {
		assertThat(this.service.erase(Part.all).block().erased()).hasSize(6);
		assertThat(this.collections).isEmpty();

		assertThat(this.service.erase(Part.all).block().erased().values()).containsOnly(0L);
		assertThat(markerFiles()).hasSize(2);
	}

	@Test
	void nothingIsErasedWhenTheBackupsCannotBeReplaced() {
		DataService withoutFolder = service(this.markers.resolve("missing").toString());

		assertThatThrownBy(() -> withoutFolder.erase(Part.all).block())
			.isInstanceOf(DataUseCase.BackupsNotReplaced.class);
		assertThat(this.collections).hasSize(6);
	}

	@Test
	void anEraseWhoseCallerLeftStillReachesTheBackups() throws Exception {
		BDDMockito.given(this.mongo.remove(ArgumentMatchers.any(Query.class), ArgumentMatchers.eq("meals")))
			.willReturn(Mono.delay(java.time.Duration.ofMillis(200)).map(tick -> DeleteResult.acknowledged(2)));

		this.service.erase(Part.meals).subscribe().dispose();

		for (int i = 0; i < 100 && markerFiles().isEmpty(); i++) {
			Thread.sleep(50);
		}
		assertThat(markerFiles()).hasSize(1);
	}

	@Test
	void theLogsNameThePartAndTheCountAndNoRecordValue(CapturedOutput logs) {
		this.service.erase(Part.all).block();

		assertThat(logs.getAll()).contains("Erased part=all records=11")
			.doesNotContain("lasagne", "porridge", "honey", OWNER, "81.5", "1996", "Europe/London", this.photoId,
					this.corrected.id());
	}

}
