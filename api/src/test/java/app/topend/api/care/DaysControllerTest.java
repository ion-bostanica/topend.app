package app.topend.api.care;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import app.topend.api.care.adapter.in.web.DaysController;
import app.topend.api.care.adapter.in.web.PlansController;
import app.topend.api.care.application.DaysService;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.Use;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The days, marks and uses with the real use cases behind them; only the stores and the profile are replaced. */
@WebFluxTest({ PlansController.class, DaysController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class, DaysControllerTest.Care.class })
class DaysControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	static final Path FIXTURE = Path.of("../web/tests/fixtures/care-days.json");

	static final Path DRAWN = Path.of("src/test/java/app/topend/api/care/domain/kit-due.json");

	static final JsonMapper JSON = JsonMapper.shared();

	@TestConfiguration
	static class Care {

		Mono<ZoneId> zone;

		Instant now;

		@Bean
		InMemoryPlanStore planStore() {
			return new InMemoryPlanStore();
		}

		@Bean
		InMemoryMarkStore markStore() {
			return new InMemoryMarkStore();
		}

		@Bean
		InMemoryUseStore useStore() {
			return new InMemoryUseStore();
		}

		@Bean
		PlansService plansService(InMemoryPlanStore plans) {
			return new PlansService(plans, () -> this.zone, clock());
		}

		@Bean
		DaysService daysService(InMemoryPlanStore plans, InMemoryMarkStore marks, InMemoryUseStore uses) {
			return new DaysService(plans, marks, uses, () -> this.zone, clock());
		}

		private Clock clock() {
			InstantSource source = () -> this.now;
			return source.withZone(ZoneOffset.UTC);
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	InMemoryPlanStore plans;

	@Autowired
	InMemoryMarkStore marks;

	@Autowired
	InMemoryUseStore uses;

	@Autowired
	Care care;

	@Autowired
	DaysService service;

	@BeforeEach
	void empty() {
		this.plans.records.clear();
		this.marks.records.clear();
		this.uses.records.clear();
		this.care.zone = Mono.just(BERLIN);
		at(TODAY, "12:00");
	}

	private void at(LocalDate date, String time) {
		this.care.now = date.atTime(LocalTime.parse(time)).atZone(BERLIN).toInstant();
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions post(String path, Object body) {
		return owner().post()
			.uri("/api/care/" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body instanceof String ? body : JSON.writeValueAsString(body))
			.exchange()
			.expectStatus();
	}

	private void create(String id, String version) {
		post("plans", "{\"id\": \"%s\", \"versionId\": \"%s-1\", \"version\": %s}".formatted(id, id, version))
			.isCreated();
	}

	private void createLater(String id, String version) {
		this.care.now = this.care.now.plusSeconds(1);
		create(id, version);
	}

	private void change(String id, String versionId, String version) {
		post("plans/" + id + "/versions", "{\"versionId\": \"%s\", \"version\": %s}".formatted(versionId, version))
			.isCreated();
	}

	private void stop(String id, String versionId, LocalDate lastDay) {
		post("plans/" + id + "/stop", Map.of("versionId", versionId, "lastDay", lastDay)).isCreated();
	}

	private void remove(String id) {
		owner().delete().uri("/api/care/plans/" + id + "?versionId=gone-" + id).exchange().expectStatus()
			.isNoContent();
	}

	private StatusAssertions asked(LocalDate from, LocalDate to) {
		return owner().get().uri("/api/care/days?from=" + from + "&to=" + to).exchange().expectStatus();
	}

	private JsonNode days(LocalDate from, LocalDate to) {
		return JSON.readTree(asked(from, to).isOk().expectBody().returnResult().getResponseBody());
	}

	private JsonNode day(LocalDate date) {
		return days(date, date).get("days").get(0);
	}

	private JsonNode item(LocalDate date) {
		return day(date).get("items").get(0);
	}

	private List<String> items(LocalDate date) {
		List<String> lines = new ArrayList<>();
		for (JsonNode item : day(date).get("items")) {
			lines.add(item.get("part").asString() + " " + item.get("name").asString());
		}
		return lines;
	}

	private static Map<String, Object> with(Map<String, Object> body, String field, Object value) {
		Map<String, Object> changed = new HashMap<>(body);
		changed.put(field, value);
		return changed;
	}

	private static Map<String, Object> mark(String id, String versionId, LocalDate date, String state) {
		return new HashMap<>(Map.of("id", id, "planId", versionId.replaceAll("-.*", ""), "versionId", versionId,
				"date", date, "part", "morning", "state", state, "ageMs", 0));
	}

	private static Map<String, Object> use(String id, String useId, LocalDate date, String time) {
		return new HashMap<>(Map.of("id", id, "useId", useId, "planId", "ibu", "versionId", "ibu-1", "date", date,
				"time", time, "amount", 400, "unit", "mg", "removed", false, "ageMs", 0));
	}

	private static void refused(StatusAssertions status, String code) {
		status.isEqualTo(422).expectBody().json("{\"code\": \"" + code + "\"}", JsonCompareMode.STRICT);
	}

	private static String vitamin(LocalDate from, int amount) {
		return """
				{"from": "%1$s", "kind": "supplement", "name": "Vitamin D", "note": "With breakfast", "unit": "µg",
				 "doses": [{"day": "%1$s", "amount": %2$d}], "schedule": "daily",
				 "parts": [{"part": "morning", "time": "07:30"}]}""".formatted(from, amount);
	}

	private static String ibuprofen(LocalDate from) {
		return """
				{"from": "%1$s", "kind": "medication", "name": "Ibuprofen", "unit": "mg",
				 "doses": [{"day": "%1$s", "amount": 400}], "schedule": "need"}""".formatted(from);
	}

	private static String skinCare(LocalDate from) {
		return """
				{"from": "%s", "kind": "routine", "name": "Skin care", "schedule": "daily",
				 "parts": [{"part": "morning"}],
				 "steps": [{"id": "a", "text": "Cleanse"}, {"id": "b", "text": "Moisturise"},
				           {"id": "c", "text": "Sunscreen"}]}""".formatted(from);
	}

	@Test
	void theAnswerIsTheOneTheAppIsTestedWith() throws Exception {
		drawnWeek();

		asked(TODAY.minusDays(6), TODAY).isOk()
			.expectBody()
			.json(Files.readString(FIXTURE), JsonCompareMode.STRICT);
	}

	/** The plans, marks and uses of the drawing (docs/design/kit/step3/data.js) in its state "today". */
	private void drawnWeek() {
		at(TODAY.minusDays(60), "06:00");
		for (JsonNode plan : JSON.readTree(DRAWN.toFile()).get("plans")) {
			createLater(plan.get("id").asString(), drawnVersion(plan));
		}
		Map<String, String> made = Map.of("morning", "07:42", "midday", "12:55", "evening", "18:40", "bedtime",
				"22:20");
		for (int ago = 6; ago >= 0; ago--) {
			LocalDate date = TODAY.minusDays(ago);
			at(date, "23:00");
			for (JsonNode item : day(date).get("items")) {
				String plan = item.get("plan").asString();
				String part = item.get("part").asString();
				boolean left = switch (ago) {
					case 0 -> !part.equals("morning") && !List.of("cre", "ome").contains(plan);
					case 1 -> List.of("mag", "tee").contains(plan);
					case 3 -> !part.equals("morning");
					case 5 -> plan.equals("cre");
					default -> false;
				};
				if (left) {
					continue;
				}
				at(date, ago == 0 && part.equals("midday") ? "13:05" : made.get(part));
				Map<String, Object> mark = mark(plan + "-" + date + "-" + part, item.get("versionId").asString(),
						date, plan.equals("ome") && (ago == 0 || ago == 2) ? "skipped" : "done");
				post("marks", with(mark, "part", part)).isCreated();
			}
		}
		at(TODAY.minusDays(4), "21:30");
		post("uses", use("u2-1", "u2", TODAY.minusDays(4), "21:30")).isCreated();
		at(TODAY, "09:10");
		post("uses", use("u1-1", "u1", TODAY, "09:10")).isCreated();
		at(TODAY, "13:20");
	}

	private static String drawnVersion(JsonNode plan) {
		JsonNode drawn = plan.get("versions").get(0);
		Map<String, Object> version = new HashMap<>();
		version.put("from", drawn.get("from").asString());
		version.put("kind", plan.get("kind").asString());
		version.put("name", plan.get("name").asString());
		version.put("purpose", plan.get("purpose").asString());
		version.put("note", drawn.get("note").asString());
		version.put("unit", drawn.get("unit").asString());
		version.put("schedule", drawn.get("freq").asString());
		version.put("every", drawn.get("every").asInt());
		version.put("end", drawn.get("end").asString().isEmpty() ? null : drawn.get("end").asString());
		version.put("doses", pairs(drawn.get("doses"), "day", "amount"));
		version.put("parts", pairs(drawn.get("parts"), "part", "time"));
		version.put("steps", pairs(drawn.get("steps"), "id", "text"));
		List<String> weekdays = new ArrayList<>();
		drawn.get("days").forEach(index -> weekdays.add(DayOfWeek.of(index.asInt() + 1).name()));
		version.put("weekdays", weekdays);
		return JSON.writeValueAsString(version);
	}

	private static List<Map<String, JsonNode>> pairs(JsonNode drawn, String first, String second) {
		List<Map<String, JsonNode>> pairs = new ArrayList<>();
		drawn.forEach(pair -> pairs.add(Map.of(first, pair.get(0), second, pair.get(1))));
		return pairs;
	}

	@Test
	void aDayListsItsItemsByPartAndThenByPlan() {
		create("mag", vitamin(TODAY, 300).replace("Vitamin D", "Magnesium").replace("morning", "bedtime"));
		createLater("amo", vitamin(TODAY, 500).replace("Vitamin D", "Amoxicillin")
			.replace("\"07:30\"}", "\"07:30\"}, {\"part\": \"bedtime\"}"));
		createLater("vid", vitamin(TODAY, 50));

		assertThat(items(TODAY)).containsExactly("morning Amoxicillin", "morning Vitamin D", "bedtime Magnesium",
				"bedtime Amoxicillin");
		JsonNode first = item(TODAY);
		assertThat(first.get("parts").asInt()).isEqualTo(2);
		assertThat(first.get("time").asString()).isEqualTo("07:30");
		assertThat(first.get("note").asString()).isEqualTo("With breakfast");
		assertThat(first.get("mark").isNull()).isTrue();
	}

	@Test
	void aDayWithoutAnythingDueNamesTheNextItemAlsoOfAPlanThatStartsLater() {
		create("vid", vitamin(TODAY.plusDays(120), 50));

		JsonNode later = days(TODAY, TODAY);
		assertThat(later.get("days").get(0).get("items")).isEmpty();
		assertThat(later.get("next").get("name").asString()).isEqualTo("Vitamin D");
		assertThat(later.get("next").get("date").asString()).isEqualTo(TODAY.plusDays(120).toString());

		create("b12", vitamin(TODAY.minusDays(1), 500).replace("Vitamin D", "Vitamin B12")
			.replace("\"daily\"", "\"every\", \"every\": 90"));

		JsonNode sooner = days(TODAY, TODAY);
		assertThat(sooner.get("days").get(0).get("items")).isEmpty();
		assertThat(sooner.get("next").get("name").asString()).isEqualTo("Vitamin B12");
		assertThat(sooner.get("next").get("date").asString()).isEqualTo(TODAY.plusDays(89).toString());
		assertThat(sooner.get("firstDay").asString()).isEqualTo(TODAY.minusDays(1).toString());
	}

	@Test
	void withoutAPlanThereIsNoFirstDayAndWithNoneDueAgainNoNext() {
		JsonNode none = days(TODAY, TODAY);
		assertThat(none.get("firstDay").isNull()).isTrue();
		assertThat(none.get("next").isNull()).isTrue();

		create("vid", vitamin(TODAY.minusDays(9), 50));
		stop("vid", "vid-2", TODAY);
		create("ibu", ibuprofen(TODAY));

		JsonNode over = days(TODAY, TODAY);
		assertThat(over.get("firstDay").asString()).isEqualTo(TODAY.minusDays(9).toString());
		assertThat(over.get("next").isNull()).isTrue();
	}

	@Test
	void aMarkedItemKeepsWhatItWasMarkedWith() {
		create("vid", vitamin(TODAY.minusDays(5), 50));
		post("marks", mark("m1", "vid-1", TODAY, "done")).isCreated();
		change("vid", "vid-2", vitamin(TODAY, 25).replace("Vitamin D", "Vitamin D3"));

		assertThat(item(TODAY).get("amount").asDouble()).isEqualTo(50);
		assertThat(item(TODAY).get("name").asString()).isEqualTo("Vitamin D");
		assertThat(item(TODAY).get("versionId").asString()).isEqualTo("vid-1");
		assertThat(item(TODAY.minusDays(1)).get("amount").asDouble()).isEqualTo(50);
		at(TODAY.plusDays(1), "08:00");
		assertThat(item(TODAY.plusDays(1)).get("amount").asDouble()).isEqualTo(25);
		assertThat(item(TODAY.plusDays(1)).get("name").asString()).isEqualTo("Vitamin D3");
	}

	@Test
	void aMarkedItemStaysInItsPartWhenItIsNoLongerDueAndCanStillBeCleared() {
		create("vid", vitamin(TODAY.minusDays(5), 50));
		post("marks", mark("m1", "vid-1", TODAY, "done")).isCreated();
		stop("vid", "vid-2", TODAY.minusDays(1));
		assertThat(items(TODAY)).containsExactly("morning Vitamin D");

		post("marks", with(mark("m2", "vid-1", TODAY, "open"), "after", "m1")).isCreated();

		assertThat(items(TODAY)).isEmpty();
		refused(post("marks", mark("m3", "vid-1", TODAY, "done")), "notDue");
	}

	@Test
	void anOlderMarkThatArrivesLaterDoesNotCount() {
		create("vid", vitamin(TODAY, 50));
		at(TODAY, "08:30");
		post("marks", mark("other", "vid-1", TODAY, "done")).isCreated();
		at(TODAY, "09:00");
		post("marks", with(mark("clear", "vid-1", TODAY, "open"), "after", "other")).isCreated();
		at(TODAY, "10:00");
		Map<String, Object> late = with(mark("phone", "vid-1", TODAY, "done"), "ageMs", 7_200_000);
		post("marks", late).isCreated().expectBody().json("{\"id\": \"phone\"}", JsonCompareMode.STRICT);
		post("marks", late).isOk().expectBody().json("{\"id\": \"phone\"}", JsonCompareMode.STRICT);

		assertThat(item(TODAY).get("mark").isNull()).isTrue();
		assertThat(this.marks.records).containsOnlyKeys("other", "clear", "phone");
	}

	@Test
	void aRecordThatALaterOneNamesNeverCountsWheneverItArrives() {
		create("vid", vitamin(TODAY, 50));
		create("ibu", ibuprofen(TODAY));
		post("marks", with(with(mark("second", "vid-1", TODAY, "skipped"), "after", "first"), "ageMs", 60_000))
			.isCreated();
		post("marks", mark("first", "vid-1", TODAY, "done")).isCreated();
		post("uses", with(with(use("u-b", "u", TODAY, "09:00"), "after", "u-a"), "ageMs", 60_000)).isCreated();
		post("uses", use("u-a", "u", TODAY, "10:00")).isCreated();

		assertThat(item(TODAY).get("mark").get("id").asString()).isEqualTo("second");
		assertThat(day(TODAY).get("asNeeded").get(0).get("uses")).singleElement()
			.satisfies(use -> assertThat(use.get("id").asString()).isEqualTo("u-b"));
	}

	@Test
	void ofTwoMarksMadeAtTheSameTimeTheOneSavedLastCounts() {
		create("vid", vitamin(TODAY, 50));
		post("marks", mark("z", "vid-1", TODAY, "done")).isCreated();
		post("marks", mark("a", "vid-1", TODAY, "skipped")).isCreated();

		assertThat(item(TODAY).get("mark").get("id").asString()).isEqualTo("a");
	}

	@Test
	void aLateMarkKeepsTheDoseOfTheVersionItNames() {
		create("vid", vitamin(TODAY.minusDays(5), 50));
		createLater("mag", vitamin(TODAY.minusDays(5), 300));
		change("vid", "vid-2", vitamin(TODAY, 25));

		post("marks", with(mark("m1", "vid-1", TODAY, "done"), "ageMs", 3_600_000)).isCreated();

		assertThat(item(TODAY).get("amount").asDouble()).isEqualTo(50);
		assertThat(item(TODAY).get("mark").get("state").asString()).isEqualTo("done");
		refused(post("marks", with(mark("m2", "vid-1", TODAY, "done"), "versionId", "mag-1")), "gone");
	}

	@Test
	void aMarkCanBeChangedAndClearedAndEveryStateStaysSaved() {
		create("vid", vitamin(TODAY, 50));
		post("marks", mark("m1", "vid-1", TODAY, "done")).isCreated();
		post("marks", with(mark("m2", "vid-1", TODAY, "skipped"), "after", "m1")).isCreated();
		assertThat(item(TODAY).get("mark").get("state").asString()).isEqualTo("skipped");
		post("marks", with(mark("m3", "vid-1", TODAY, "open"), "after", "m2")).isCreated();

		assertThat(item(TODAY).get("mark").isNull()).isTrue();
		assertThat(this.marks.all().collectList().block()).extracting(Mark::state)
			.containsExactly(MarkState.done, MarkState.skipped, MarkState.open);
		assertThat(this.marks.records.values()).extracting(Mark::author).containsOnly(OWNER_SUB);
	}

	@Test
	void theStepsOfARoutineAreMarkedOneByOneOrAllAtOnce() {
		create("skm", skinCare(TODAY));
		post("marks", with(mark("m1", "skm-1", TODAY, "open"), "steps", Map.of("a", "done", "b", "done")))
			.isCreated();
		assertThat(item(TODAY).get("mark").toString()).contains("\"state\":\"open\"",
				"\"steps\":{\"a\":\"done\",\"b\":\"done\",\"c\":\"open\"}");

		post("marks", with(mark("m2", "skm-1", TODAY, "done"), "steps", Map.of("a", "done", "b", "done", "c", "skipped")))
			.isCreated();
		assertThat(item(TODAY).get("mark").toString()).contains("\"state\":\"open\"",
				"\"steps\":{\"a\":\"done\",\"b\":\"done\",\"c\":\"skipped\"}");

		post("marks", mark("m3", "skm-1", TODAY, "done")).isCreated();
		assertThat(item(TODAY).get("mark").toString()).contains("\"state\":\"done\"",
				"\"steps\":{\"a\":\"done\",\"b\":\"done\",\"c\":\"done\"}");

		post("marks", mark("m4", "skm-1", TODAY, "open")).isCreated();
		assertThat(item(TODAY).get("mark").isNull()).isTrue();
		refused(post("marks", with(mark("m5", "skm-1", TODAY, "done"), "steps", Map.of("x", "done"))), "steps");
		refused(post("marks", with(mark("m5", "skm-1", TODAY, "done"), "steps", Map.of("a", "half"))), "steps");
	}

	@Test
	void aMarkForAnotherDayThanAPlannedOneIsRefused() {
		create("vid", vitamin(TODAY.minusDays(3), 50));
		stop("vid", "vid-2", TODAY.minusDays(1));
		create("mag", vitamin(TODAY, 300));

		refused(post("marks", mark("m", "mag-1", TODAY.plusDays(1), "done")), "ahead");
		refused(post("marks", mark("m", "vid-1", TODAY.minusDays(4), "done")), "notDue");
		refused(post("marks", mark("m", "vid-1", TODAY, "done")), "notDue");
		refused(post("marks", with(mark("m", "mag-1", TODAY, "done"), "part", "evening")), "notDue");
		refused(post("marks", mark("m", "never-1", TODAY, "done")), "gone");
		post("marks", mark("kept", "mag-1", TODAY, "done")).isCreated();
		remove("mag");
		refused(post("marks", mark("m", "mag-1", TODAY, "done")), "gone");
		assertThat(items(TODAY)).isEmpty();
		this.plans.records.clear();
		refused(post("marks", mark("m", "vid-1", TODAY.minusDays(1), "done")), "gone");
		assertThat(this.marks.records).containsOnlyKeys("kept");
	}

	@Test
	void aMalformedMarkOrATakenIdIsRefused() {
		create("vid", vitamin(TODAY.minusDays(1), 50));
		Map<String, Object> mark = mark("m1", "vid-1", TODAY, "done");
		refused(post("marks", with(mark, "id", "no spaces")), "id");
		refused(post("marks", with(mark, "after", "m1")), "after");
		refused(post("marks", with(mark, "after", "no spaces")), "after");
		refused(post("marks", with(mark, "date", null)), "date");
		refused(post("marks", with(mark, "part", "noon")), "part");
		refused(post("marks", with(mark, "state", "half")), "state");
		assertThat(this.marks.records).isEmpty();

		post("marks", mark).isCreated();
		refused(post("marks", with(mark, "date", TODAY.minusDays(1))), "id");
	}

	@Test
	void todayIsTheOwnersDayFarFromUtc() {
		this.care.zone = Mono.just(ZoneId.of("Pacific/Auckland"));
		this.care.now = Instant.parse("2026-12-23T10:59:00Z");
		create("vid", vitamin(TODAY, 50));
		create("ibu", ibuprofen(TODAY));
		LocalDate next = TODAY.plusDays(1);

		assertThat(days(TODAY, TODAY).get("today").asString()).isEqualTo("2026-12-23");
		refused(post("marks", mark("m1", "vid-1", next, "done")), "ahead");
		refused(post("uses", use("u1", "u", next, "00:01")), "ahead");

		this.care.now = Instant.parse("2026-12-23T11:01:00Z");
		assertThat(days(next, next).get("today").asString()).isEqualTo("2026-12-24");
		post("marks", mark("m1", "vid-1", next, "done")).isCreated();
		post("uses", use("u1", "u", next, "00:01")).isCreated();

		this.care.zone = Mono.just(ZoneId.of("Pacific/Honolulu"));
		assertThat(days(TODAY, TODAY).get("today").asString()).isEqualTo("2026-12-23");
	}

	@Test
	void theMadeTimeIsTheServicesClockMinusTheAge() {
		create("vid", vitamin(TODAY.minusDays(5), 50));
		post("marks", with(mark("ahead", "vid-1", TODAY, "done"), "ageMs", -60_000)).isCreated();
		post("marks", with(mark("old", "vid-1", TODAY.minusDays(3), "done"), "ageMs", 259_200_000)).isCreated();

		assertThat(this.marks.records.get("ahead").madeAt()).isEqualTo(this.care.now);
		assertThat(this.marks.records.get("old").madeAt()).isEqualTo("2026-12-20T11:00:00Z");
		assertThat(this.marks.records.get("old").savedAt()).isEqualTo(this.care.now);
		assertThat(item(TODAY.minusDays(3)).get("mark").get("madeAt").asString()).isEqualTo("2026-12-20T11:00:00Z");
	}

	@Test
	void aUseIsLoggedChangedAndRemoved() {
		create("ibu", ibuprofen(TODAY.minusDays(9)));
		assertThat(day(TODAY).get("items")).isEmpty();
		post("uses", use("early", "e", TODAY.minusDays(2), "21:30")).isCreated();
		post("uses", use("u-1", "u", TODAY, "09:10")).isCreated();
		post("uses", use("u-1", "u", TODAY, "09:10")).isOk();
		change("ibu", "ibu-2", ibuprofen(TODAY).replace("mg", "tablet").replace("400", "1"));
		post("uses", with(with(use("u-2", "u", TODAY, "09:40"), "after", "u-1"), "amount", 200)).isCreated();

		JsonNode entry = day(TODAY).get("asNeeded").get(0);
		assertThat(entry.get("amount").asDouble()).isEqualTo(1);
		assertThat(entry.get("unit").asString()).isEqualTo("tablet");
		assertThat(entry.get("offered").asBoolean()).isTrue();
		assertThat(entry.get("notOffered").isNull()).isTrue();
		assertThat(entry.get("lastUse").toString()).isEqualTo("{\"date\":\"2026-12-21\",\"time\":\"21:30\"}");
		assertThat(entry.get("uses").toString()).isEqualTo(
				"[{\"useId\":\"u\",\"id\":\"u-2\",\"time\":\"09:40\",\"amount\":200.0,\"unit\":\"mg\"}]");

		post("uses", with(with(use("u-3", "u", TODAY, "09:40"), "after", "u-2"), "removed", true)).isCreated();
		assertThat(day(TODAY).get("asNeeded").get(0).get("uses")).isEmpty();
		assertThat(this.uses.all().collectList().block()).extracting(Use::id)
			.containsExactlyInAnyOrder("early", "u-1", "u-2", "u-3");
		assertThat(this.uses.records.values()).extracting(Use::author).containsOnly(OWNER_SUB);
	}

	@Test
	void aRoutineIsLoggedAsAWhole() {
		create("ibu", skinCare(TODAY).replace("daily", "need"));
		post("uses", use("u-1", "u", TODAY, "09:10")).isCreated();

		JsonNode entry = day(TODAY).get("asNeeded").get(0);
		assertThat(entry.get("steps")).hasSize(3);
		assertThat(entry.get("uses").get(0).get("amount").isNull()).isTrue();
		assertThat(entry.get("uses").get(0).get("unit").isNull()).isTrue();
	}

	@Test
	void aUseThatCannotBeSavedIsRefused() {
		create("ibu", ibuprofen(TODAY.minusDays(2)));
		create("vid", vitamin(TODAY.minusDays(2), 50));
		Map<String, Object> use = use("u-1", "u", TODAY, "09:10");
		refused(post("uses", with(use, "time", "12:01")), "ahead");
		refused(post("uses", with(use, "date", TODAY.plusDays(1))), "ahead");
		refused(post("uses", with(use, "date", TODAY.minusDays(3))), "notOffered");
		refused(post("uses", with(with(use, "planId", "vid"), "versionId", "vid-1")), "notOffered");
		refused(post("uses", with(use, "versionId", "vid-1")), "gone");
		refused(post("uses", with(use, "planId", "never")), "gone");
		refused(post("uses", with(use, "time", "soon")), "time");
		refused(post("uses", with(use, "date", null)), "date");
		refused(post("uses", with(use, "amount", 0)), "amount");
		refused(post("uses", with(use, "unit", "spoon")), "unit");
		refused(post("uses", with(use, "useId", "")), "useId");
		refused(post("uses", with(use, "id", null)), "id");
		assertThat(this.uses.records).isEmpty();

		post("uses", with(use, "time", "12:00")).isCreated();
		refused(post("uses", with(use, "useId", "other")), "id");
	}

	@Test
	void anEndedOrScheduledPlanShowsItsUsesAndTakesNoNewOne() {
		create("ibu", ibuprofen(TODAY.minusDays(2)));
		post("uses", use("u-1", "u", TODAY, "09:10")).isCreated();
		stop("ibu", "ibu-2", TODAY.minusDays(1));

		JsonNode ended = day(TODAY).get("asNeeded").get(0);
		assertThat(ended.get("offered").asBoolean()).isFalse();
		assertThat(ended.get("notOffered").get("reason").asString()).isEqualTo("ended");
		assertThat(ended.get("notOffered").get("lastDay").asString()).isEqualTo("2026-12-22");
		assertThat(ended.get("uses")).hasSize(1);
		refused(post("uses", use("n-1", "n", TODAY, "10:00")), "notOffered");
		post("uses", with(use("u-2", "u", TODAY, "09:20"), "after", "u-1")).isCreated();

		change("ibu", "ibu-3", vitamin(TODAY, 400));
		JsonNode scheduled = day(TODAY).get("asNeeded").get(0);
		assertThat(scheduled.get("notOffered").get("reason").asString()).isEqualTo("scheduled");
		assertThat(scheduled.get("notOffered").get("schedule").asString()).isEqualTo("daily");
		assertThat(scheduled.get("uses").get(0).get("time").asString()).isEqualTo("09:20");

		post("uses", with(with(use("u-3", "u", TODAY, "09:20"), "after", "u-2"), "removed", true)).isCreated();
		assertThat(day(TODAY).get("asNeeded")).isEmpty();
	}

	@Test
	void aRangeThatIsTooLongOrEndsAheadIsRefused() {
		asked(TODAY.minusDays(30), TODAY).isOk();
		asked(TODAY.minusDays(31), TODAY).isBadRequest();
		asked(TODAY, TODAY.plusDays(1)).isBadRequest();
		asked(TODAY, TODAY.minusDays(1)).isBadRequest();
	}

	@Test
	void withoutAProfileEveryAddressAnswersNoZone() {
		this.care.zone = Mono.empty();

		for (StatusAssertions status : List.of(asked(TODAY.minusDays(40), TODAY),
				post("marks", mark("m", "vid-1", TODAY, "done")), post("uses", use("u-1", "u", TODAY, "09:10")))) {
			status.isEqualTo(409).expectBody().json("{\"code\": \"noZone\"}", JsonCompareMode.STRICT);
		}
		assertThat(this.marks.records).isEmpty();
		assertThat(this.uses.records).isEmpty();
	}

	@Test
	void signedOutIsRefused() {
		this.client.get()
			.uri("/api/care/days?from=2026-12-23&to=2026-12-23")
			.exchange()
			.expectStatus()
			.isUnauthorized();
		for (String path : List.of("marks", "uses")) {
			this.client.mutateWith(SecurityMockServerConfigurers.csrf())
				.post()
				.uri("/api/care/" + path)
				.contentType(MediaType.APPLICATION_JSON)
				.bodyValue("{}")
				.exchange()
				.expectStatus()
				.isUnauthorized();
		}
	}

	@Test
	void theUseCaseAnswersAsManyDaysAsAskedFor() {
		create("vid", vitamin(TODAY.minusDays(400), 50));

		assertThat(this.service.days(TODAY.minusDays(400), TODAY).block().days()).hasSize(401)
			.allSatisfy(day -> assertThat(day.items()).hasSize(1));
		assertThatThrownBy(() -> this.service.days(TODAY, TODAY.plusDays(1)).block())
			.isInstanceOf(DaysUseCase.BadRange.class);
	}

}
