package app.topend.api.data;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.nutrition.adapter.out.mongo.MongoMealStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoPhotoStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProfileStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoProposalStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoSettingsStore;
import app.topend.api.data.application.DataService;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import com.mongodb.client.result.UpdateResult;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentMatchers;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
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
class DataServiceTest {

	static final Instant NOON = Instant.parse("2026-12-22T12:00:00Z");

	static final String OWNER = "owner-sub";

	private final Map<String, List<Object>> collections = new LinkedHashMap<>();

	private final JsonMapper json = JsonMapper.builder().build();

	private final ReactiveMongoTemplate mongo = inMemory();

	private final MongoMealStore meals = new MongoMealStore(this.mongo);

	private final MongoProposalStore proposals = new MongoProposalStore(this.mongo);

	private final MongoPhotoStore photos = new MongoPhotoStore(this.mongo);

	private final MongoProfileStore profiles = new MongoProfileStore(this.mongo);

	private final MongoSettingsStore settings = new MongoSettingsStore(this.mongo);

	private DataService service;

	private String photoId;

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
			.willReturn(Mono.empty());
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
		this.service = new DataService(
				List.of(this.meals, this.proposals, this.photos, this.profiles, this.settings), this.json);
		this.photoId = this.photos.save(new byte[] { 1, 2, 3 }).block();
		Meal first = eat("meal-1", MealProposal.Source.photo, this.photoId, null, "lasagne", 800);
		this.meals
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

}
