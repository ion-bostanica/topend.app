package app.topend.api.nutrition;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.StreamSupport;

import app.topend.api.nutrition.adapter.in.web.TargetsController;
import app.topend.api.nutrition.adapter.in.web.WeighInsController;
import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.WeighInsService;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.weight.WeighIn;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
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

/** The weigh-ins and the targets that rest on them, with the real use cases; only the stores are replaced. */
@WebFluxTest({ WeighInsController.class, TargetsController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class, WeighInsControllerTest.Nutrition.class })
class WeighInsControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final LocalDate SET_UP = LocalDate.of(2026, 12, 13);

	static final Path FIXTURE = Path.of("../web/tests/fixtures/weigh-ins.json");

	static final JsonMapper JSON = JsonMapper.shared();

	@TestConfiguration
	static class Nutrition {

		Instant now;

		@Bean
		InMemoryWeighInStore weighInStore() {
			return new InMemoryWeighInStore();
		}

		@Bean
		InMemoryProfileStore profileStore() {
			return new InMemoryProfileStore();
		}

		@Bean
		WeighInsService weighInsService(InMemoryWeighInStore weighIns, InMemoryProfileStore profiles) {
			return new WeighInsService(weighIns, profiles, clock());
		}

		@Bean
		TargetsService targetsService(InMemoryWeighInStore weighIns, InMemoryProfileStore profiles) {
			return new TargetsService(profiles, new InMemorySettingsStore(), new SavedBodyWeight(weighIns, profiles),
					(from, to) -> Mono.just(Map.of()), PlannedDayTypePort.NOTHING_PLANNED, clock());
		}

		private Clock clock() {
			InstantSource source = () -> this.now;
			return source.withZone(ZoneOffset.UTC);
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	InMemoryWeighInStore weighIns;

	@Autowired
	InMemoryProfileStore profiles;

	@Autowired
	Nutrition nutrition;

	@BeforeEach
	void aProfileWith81Point6() {
		this.weighIns.records.clear();
		this.profiles.versions.clear();
		setUp("typed-1", 81.6, SET_UP, SET_UP);
		at(TODAY, "12:00");
	}

	private void setUp(String id, double kg, LocalDate weighed, LocalDate saved) {
		this.profiles.versions.add(new Profile(id, 180, LocalDate.of(1996, 6, 1), Profile.Sex.male, kg, weighed,
				BERLIN.getId(), OWNER_SUB, saved.atTime(9, 0).atZone(BERLIN).toInstant()));
	}

	private void at(LocalDate date, String time) {
		this.nutrition.now = date.atTime(LocalTime.parse(time)).atZone(BERLIN).toInstant();
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private static Map<String, Object> weighIn(String id, LocalDate date, double kg) {
		return new HashMap<>(Map.of("id", id, "date", date, "kg", kg, "ageMs", 0));
	}

	private static Map<String, Object> with(Map<String, Object> weighIn, String field, Object value) {
		Map<String, Object> changed = new HashMap<>(weighIn);
		changed.put(field, value);
		return changed;
	}

	private StatusAssertions post(Map<String, Object> weighIn) {
		this.nutrition.now = this.nutrition.now.plusSeconds(1);
		return owner().post()
			.uri("/api/nutrition/weigh-ins")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(JSON.writeValueAsString(weighIn))
			.exchange()
			.expectStatus();
	}

	private StatusAssertions delete(LocalDate date, String id) {
		this.nutrition.now = this.nutrition.now.plusSeconds(1);
		return owner().delete().uri("/api/nutrition/weigh-ins/" + date + "?id=" + id).exchange().expectStatus();
	}

	private static void refused(StatusAssertions status, String code) {
		status.isEqualTo(422).expectBody().json("{\"code\": \"" + code + "\"}", JsonCompareMode.STRICT);
	}

	private static void changed(StatusAssertions status, String... ranges) {
		byte[] body = status.isCreated().expectBody().returnResult().getResponseBody();
		assertThat(StreamSupport.stream(JSON.readTree(body).get("changed").spliterator(), false)
			.map(range -> (range.get("from").isNull() ? "" : range.get("from").asString()) + ".."
					+ range.get("to").asString()))
			.containsExactly(ranges);
	}

	private JsonNode read(String path) {
		return JSON.readTree(owner().get()
			.uri("/api/nutrition/" + path)
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.returnResult()
			.getResponseBody());
	}

	private List<String> listed() {
		return StreamSupport.stream(read("weigh-ins").spliterator(), false)
			.map(each -> each.get("date").asString() + " " + each.get("kg").asDouble())
			.toList();
	}

	private String target(LocalDate date) {
		JsonNode day = read("targets?from=" + date + "&to=" + date).get(0);
		return day.get("weightKg").asDouble() + " of " + day.get("weightDate").asString();
	}

	private static LocalDate december(int day) {
		return LocalDate.of(2026, 12, day);
	}

	@Test
	void theAnswersAreTheOnesTheAppIsTestedWith() throws Exception {
		JsonNode fixture = JSON.readTree(Files.readString(FIXTURE));
		assertAnswer(owner().get().uri("/api/nutrition/weigh-ins").exchange().expectStatus().isOk(),
				fixture.get("only"));
		assertAnswer(delete(SET_UP, "r-1").isEqualTo(422), fixture.get("refused"));
		post(weighIn("w-3", december(27), 80.4)).isCreated();
		post(weighIn("w-4", december(29), 80.1)).isCreated();
		assertAnswer(post(weighIn("w-2", december(20), 81)).isCreated(), fixture.get("savedPast"));
		assertAnswer(post(weighIn("w-5", TODAY, 79.9)).isCreated(), fixture.get("savedToday"));
		assertAnswer(owner().get().uri("/api/nutrition/weigh-ins").exchange().expectStatus().isOk(),
				fixture.get("weighIns"));
		assertAnswer(post(weighIn("w-0", december(6), 82)).isCreated(), fixture.get("savedFirst"));
		assertAnswer(post(with(with(weighIn("w-6", december(28), 81), "movedFrom", december(20)), "after", "w-2"))
			.isCreated(), fixture.get("moved"));
	}

	private static void assertAnswer(WebTestClient.ResponseSpec answer, JsonNode expected) {
		answer.expectBody().json(expected.toString(), JsonCompareMode.STRICT);
	}

	@Test
	void aWeighInTakesThePlaceOfTheTypedWeightAndItsRemovalDoesNotBringItBack() {
		assertThat(listed()).containsExactly("2026-12-13 81.6");
		post(weighIn("w-1", TODAY, 80)).isCreated();

		post(weighIn("w-2", SET_UP, 83)).isCreated();
		assertThat(listed()).containsExactly("2026-12-30 80.0", "2026-12-13 83.0");
		assertThat(target(december(20))).isEqualTo("83.0 of 2026-12-13");

		delete(SET_UP, "r-1").isNoContent();
		assertThat(listed()).containsExactly("2026-12-30 80.0");
		assertThat(target(december(20))).isEqualTo("80.0 of 2026-12-30");
	}

	@Test
	void theTypedWeightItselfCanBeRemovedAndMoved() {
		post(weighIn("w-1", TODAY, 80)).isCreated();
		changed(post(with(with(weighIn("w-2", december(20), 81.6), "movedFrom", SET_UP), "after", "typed-1")));
		assertThat(listed()).containsExactly("2026-12-30 80.0", "2026-12-20 81.6");

		delete(december(20), "r-1").isNoContent();
		assertThat(listed()).containsExactly("2026-12-30 80.0");
	}

	@Test
	void aSecondWeighInOfADateReplacesTheFirstAndBothStaySavedWithTheOwnerAsAuthor() {
		post(weighIn("w-1", TODAY, 80)).isCreated();
		post(with(weighIn("w-2", TODAY, 79), "author", "someone-else")).isCreated();

		assertThat(listed()).containsExactly("2026-12-30 79.0", "2026-12-13 81.6");
		assertThat(this.weighIns.records).containsOnlyKeys("w-1", "w-2");
		assertThat(this.weighIns.records.values()).extracting(WeighIn::author).containsOnly(OWNER_SUB);
	}

	@Test
	void aMoveFreesTheOldDateAndReplacesTheWeighInOfATakenOne() {
		post(weighIn("w-1", december(20), 81)).isCreated();
		post(weighIn("w-2", december(25), 80)).isCreated();

		post(with(with(weighIn("w-3", december(22), 81), "movedFrom", december(20)), "after", "w-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-25 80.0", "2026-12-22 81.0", "2026-12-13 81.6");

		post(with(with(weighIn("w-4", december(25), 81), "movedFrom", december(22)), "after", "w-3")).isCreated();
		assertThat(listed()).containsExactly("2026-12-25 81.0", "2026-12-13 81.6");

		post(with(with(weighIn("w-5", december(20), 81), "movedFrom", december(25)), "after", "w-4")).isCreated();
		assertThat(listed()).containsExactly("2026-12-20 81.0", "2026-12-13 81.6");
	}

	@Test
	void theOnlyWeighInIsNotRemovedWhetherTypedOrLogged() {
		refused(delete(SET_UP, "r-1"), "only");
		post(weighIn("w-1", TODAY, 80)).isCreated();
		delete(SET_UP, "r-2").isNoContent();

		refused(delete(TODAY, "r-3"), "only");
		assertThat(listed()).containsExactly("2026-12-30 80.0");
		assertThat(this.weighIns.records).containsOnlyKeys("w-1", "r-2");
	}

	@Test
	void aRemovalSentAgainOrOfADateWithoutAWeighInChangesNothing() {
		post(weighIn("w-1", TODAY, 80)).isCreated();
		delete(TODAY, "r-1").isNoContent();
		delete(TODAY, "r-1").isNoContent();
		delete(december(1), "r-2").isNoContent();
		refused(delete(SET_UP, "r-1"), "id");
		refused(delete(TODAY, "w-1"), "id");

		assertThat(this.weighIns.records).containsOnlyKeys("w-1", "r-1");
	}

	@Test
	void aWeightOutsideTheLimitsOrAheadOfNowIsRefused() {
		refused(post(weighIn("w-1", TODAY, 29.9)), "kg");
		refused(post(weighIn("w-1", TODAY, 300.1)), "kg");
		refused(post(with(weighIn("w-1", TODAY, 80), "kg", null)), "kg");
		refused(post(with(weighIn("w-1", TODAY, 80), "date", null)), "date");
		refused(post(with(weighIn("w-1", TODAY, 80), "ageMs", -1)), "ahead");
		refused(post(weighIn("w-1", TODAY.plusDays(1), 80)), "ahead");
		refused(post(weighIn("w 1", TODAY, 80)), "id");
		refused(post(with(weighIn("w-1", TODAY, 80), "after", "w-1")), "after");
		assertThat(this.weighIns.records).isEmpty();

		post(weighIn("w-1", TODAY, 30)).isCreated();
		post(weighIn("w-2", TODAY, 300)).isCreated();
		at(TODAY.plusDays(1), "00:10");
		post(weighIn("w-3", TODAY.plusDays(1), 80)).isCreated();
	}

	@Test
	void aWeighInNamesThePastDaysItChanged() {
		changed(post(weighIn("w-1", december(27), 80)), "2026-12-27..2026-12-29");
		changed(post(weighIn("w-2", december(20), 81)), "2026-12-20..2026-12-26");
		changed(post(weighIn("w-3", TODAY, 79)));
		changed(post(weighIn("w-4", december(20), 81)));
		changed(post(weighIn("w-5", december(10), 83)), "..2026-12-12");
	}

	@Test
	void aWeighInMovedPastAnotherNamesEveryRange() {
		post(weighIn("w-1", december(16), 81)).isCreated();
		post(weighIn("w-2", december(20), 80)).isCreated();

		changed(post(with(with(weighIn("w-3", december(24), 81), "movedFrom", december(16)), "after", "w-1")),
				"2026-12-16..2026-12-19", "2026-12-24..2026-12-29");
		changed(post(with(with(weighIn("w-4", december(27), 81.6), "movedFrom", SET_UP), "after", "typed-1")),
				"..2026-12-19", "2026-12-27..2026-12-29");
	}

	@Test
	void aDayBeforeEveryWeighInUsesTheEarliestOneAndNamesItsDate() {
		post(weighIn("w-1", december(10), 83)).isCreated();

		assertThat(target(december(1))).isEqualTo("83.0 of 2026-12-10");
		assertThat(target(december(12))).isEqualTo("83.0 of 2026-12-10");
		assertThat(target(december(13))).isEqualTo("81.6 of 2026-12-13");
	}

	@Test
	void aWeightKeptThroughAnEraseOfTheTargetsIsRefusedAfterTheNewSetUp() {
		this.profiles.versions.clear();
		owner().get()
			.uri("/api/nutrition/weigh-ins")
			.exchange()
			.expectStatus()
			.isEqualTo(409)
			.expectBody()
			.json("{\"code\": \"noZone\"}", JsonCompareMode.STRICT);
		post(weighIn("w-1", december(20), 70)).isEqualTo(409);
		delete(december(20), "r-1").isEqualTo(409);
		setUp("typed-2", 80, TODAY, TODAY);

		refused(post(with(weighIn("w-1", december(20), 70), "ageMs", Duration.ofHours(4).toMillis())), "gone");

		assertThat(this.weighIns.records).isEmpty();
		assertThat(target(december(20))).isEqualTo("80.0 of 2026-12-30");
		post(with(weighIn("w-2", december(20), 70), "ageMs", Duration.ofHours(1).toMillis())).isCreated();
	}

	@Test
	void aChangeOfAWeighInThatWasRemovedOrMovedSinceIsRefused() {
		post(weighIn("w-1", december(20), 81)).isCreated();
		delete(december(20), "r-1").isNoContent();

		refused(post(with(weighIn("w-2", december(20), 82), "after", "w-1")), "gone");
		refused(post(with(weighIn("w-2", december(21), 81), "movedFrom", december(20))), "gone");
		post(with(weighIn("w-3", december(20), 82), "after", "r-1")).isCreated();
		post(with(with(weighIn("w-4", december(21), 82), "movedFrom", december(20)), "after", "w-3")).isCreated();
		refused(post(with(weighIn("w-5", december(20), 83), "after", "w-3")), "gone");

		assertThat(listed()).containsExactly("2026-12-21 82.0", "2026-12-13 81.6");
	}

	@Test
	void aChangeOfAWeighInThatWasErasedIsRefused() {
		setUp("typed-2", 80, TODAY, TODAY);
		this.profiles.versions.removeFirst();

		refused(post(with(weighIn("w-2", december(20), 70), "after", "erased-1")), "gone");
		refused(post(with(with(weighIn("w-2", december(21), 70), "after", "erased-1"), "movedFrom", TODAY)), "gone");

		assertThat(this.weighIns.records).isEmpty();
		assertThat(target(december(20))).isEqualTo("80.0 of 2026-12-30");
	}

	@Test
	void aChangeOfAWeighInOnItsWayWithoutAnAnswerIsSavedWhetherItArrivedOrNot() {
		post(with(with(weighIn("w-2", december(20), 81), "after", "lost-1"), "unanswered", true)).isCreated();
		post(with(with(weighIn("w-3", december(20), 82), "after", "w-2"), "unanswered", true)).isCreated();

		assertThat(listed()).containsExactly("2026-12-20 82.0", "2026-12-13 81.6");
	}

	@Test
	void aWeighInMadeBeforeTheRemovalOfItsDateIsRefusedAndOneMadeAfterItCounts() {
		post(weighIn("w-1", december(20), 81)).isCreated();
		this.nutrition.now = this.nutrition.now.plus(Duration.ofHours(1));
		delete(december(20), "r-1").isNoContent();

		refused(post(with(weighIn("w-2", december(20), 82), "ageMs", Duration.ofMinutes(30).toMillis())), "gone");
		assertThat(this.weighIns.records).containsOnlyKeys("w-1", "r-1");

		post(weighIn("w-3", december(20), 83)).isCreated();
		assertThat(listed()).containsExactly("2026-12-20 83.0", "2026-12-13 81.6");
	}

	@Test
	void afterTheUndoOfAnEraseTheWeightMadeLastCounts() {
		post(weighIn("w-1", TODAY, 80)).isCreated();
		setUp("typed-2", 82, TODAY, TODAY);
		this.profiles.versions.removeLast();
		this.profiles.versions.add(new Profile("typed-2", 180, LocalDate.of(1996, 6, 1), Profile.Sex.male, 82, TODAY,
				BERLIN.getId(), OWNER_SUB, this.nutrition.now.plusSeconds(60)));
		this.nutrition.now = this.nutrition.now.plusSeconds(120);

		assertThat(listed()).containsExactly("2026-12-30 82.0", "2026-12-13 81.6");
		assertThat(target(TODAY)).isEqualTo("82.0 of 2026-12-30");
		post(weighIn("w-2", TODAY, 79)).isCreated();
		assertThat(target(TODAY)).isEqualTo("79.0 of 2026-12-30");
		delete(TODAY, "r-1").isNoContent();
		assertThat(listed()).containsExactly("2026-12-13 81.6");
	}

	@Test
	void theDateOfAMoveWithoutAnAnswerIsFreedByTheNextWeighInWhetherTheMoveArrivedOrNot() {
		post(weighIn("w-1", december(20), 80)).isCreated();
		Map<String, Object> move = with(with(weighIn("m-1", december(21), 80), "movedFrom", december(20)), "after", "w-1");
		Map<String, Object> next = with(with(with(weighIn("m-2", december(21), 80.5), "movedFrom", december(20)), "after",
				"m-1"), "unanswered", true);
		post(next).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 80.5", "2026-12-13 81.6");

		this.weighIns.records.remove("m-2");
		post(move).isCreated();
		post(weighIn("w-9", december(20), 79)).isCreated();
		post(next).isCreated();
		post(next).isOk();
		post(with(with(next, "id", "m-3"), "after", "m-2")).isCreated();
		assertThat(listed()).as("the weigh-in made for the freed date since stays")
			.containsExactly("2026-12-21 80.5", "2026-12-20 79.0", "2026-12-13 81.6");
	}

	private static Map<String, Object> after(String unanswered, Map<String, Object> weighIn) {
		return with(with(with(weighIn, "after", unanswered), "unanswered", true), "movedFrom", december(20));
	}

	@Test
	void aWeighInAfterALostOneIsSavedWhenTheMoveBeforeThatOneArrived() {
		post(weighIn("w-1", december(20), 80)).isCreated();
		post(with(with(weighIn("m-1", december(21), 80), "movedFrom", december(20)), "after", "w-1")).isCreated();

		Map<String, Object> third = after("m-2", weighIn("m-3", december(21), 81));
		changed(post(third), "2026-12-21..2026-12-29");
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-13 81.6");
		post(third).isOk()
			.expectBody()
			.json("{\"id\": \"m-3\", \"changed\": [{\"from\": \"2026-12-21\", \"to\": \"2026-12-29\"}]}",
					JsonCompareMode.STRICT);

		post(after("m-3", weighIn("m-4", december(21), 82))).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 82.0", "2026-12-13 81.6");

		delete(december(21), "r-1").isNoContent();
		post(third).isOk();
		refused(post(after("m-5", weighIn("m-6", december(21), 83))), "gone");
		assertThat(listed()).containsExactly("2026-12-13 81.6");
	}

	@Test
	void aWeighInAfterALostOneIsRefusedWhenItsWeighInWasRemovedMovedElsewhereOrErased() {
		Map<String, Object> third = after("m-2", weighIn("m-3", december(21), 81));
		refused(post(third), "gone");

		post(weighIn("w-1", december(20), 80)).isCreated();
		delete(december(20), "r-1").isNoContent();
		refused(post(third), "gone");

		post(weighIn("w-2", december(20), 80)).isCreated();
		post(with(with(weighIn("w-3", december(25), 80), "movedFrom", december(20)), "after", "w-2")).isCreated();
		refused(post(third), "gone");
		assertThat(listed()).containsExactly("2026-12-25 80.0", "2026-12-13 81.6");
	}

	@Test
	void aWeightLoggedOnTheOldDateAfterAMoveThatArrivedStaysWhenALaterOneWasLost() {
		moveThenLogOnTheOldDate();

		Map<String, Object> third = after("m-2", weighIn("m-3", december(21), 81));
		changed(post(third), "2026-12-21..2026-12-29");
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-20 79.0", "2026-12-13 81.6");
		post(third).isOk();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-20 79.0", "2026-12-13 81.6");
	}

	@Test
	void aWeightLoggedOnTheOldDateAfterTheMoveOfAnotherStays() {
		moveThenLogOnTheOldDate();

		post(with(after("m-2", weighIn("m-3", december(21), 81)), "moved", "w-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-20 79.0", "2026-12-13 81.6");
	}

	@Test
	void theDateOfASecondMoveThatNeverArrivedIsFreedThoughAnEarlierOneBetweenTheSameDatesDid() {
		moveThenLogOnTheOldDate();

		post(with(after("m-2", weighIn("m-3", december(21), 81)), "moved", "w-9")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-13 81.6");
	}

	@Test
	void aWeighInAfterALostOneIsRefusedWhenItsWeighInWasRemovedAndTheOldDateHasANewWeight() {
		moveThenLogOnTheOldDate();
		delete(december(21), "r-1").isNoContent();

		refused(post(after("m-2", weighIn("m-3", december(21), 81))), "gone");
		assertThat(listed()).containsExactly("2026-12-20 79.0", "2026-12-13 81.6");
	}

	private void moveThenLogOnTheOldDate() {
		post(weighIn("w-1", december(20), 80)).isCreated();
		post(with(with(weighIn("m-1", december(21), 80), "movedFrom", december(20)), "after", "w-1")).isCreated();
		post(weighIn("w-9", december(20), 79)).isCreated();
	}

	@Test
	void aSecondMoveBetweenTheSameDatesFreesTheOldOneWhenNoAnswerWasLost() {
		moveThenLogOnTheOldDate();

		Map<String, Object> second = secondMove();
		post(second).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 79.0", "2026-12-13 81.6");
		post(second).isOk();
		assertThat(listed()).containsExactly("2026-12-21 79.0", "2026-12-13 81.6");
	}

	@ParameterizedTest
	@CsvSource({ "false, m-1", "false, m-2", "true, m-1", "true, m-2" })
	void theWeighInAfterASecondMoveWithoutAnAnswerFreesTheOldDate(boolean arrived, String after) {
		moveThenLogOnTheOldDate();
		if (arrived) {
			post(secondMove()).isCreated();
		}

		post(with(after(after, weighIn("m-3", december(21), 81)), "moved", "w-9")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-13 81.6");
	}

	private static Map<String, Object> secondMove() {
		return with(with(with(weighIn("m-2", december(21), 79), "movedFrom", december(20)), "after", "m-1"), "moved",
				"w-9");
	}

	/**
	 * A weigh-in of 81 kg for 21 Dec that names 20 Dec as the date it had before. On 20 Dec w-1 (80 kg) was
	 * logged first; m-1 moved it to 21 Dec, or never arrived; w-9 (79 kg) was logged there afterwards.
	 */
	@ParameterizedTest(name = "{0}, chain {1}, moved {2}: {3}")
	@CsvSource(nullValues = "-", textBlock = """
			# what is on 20 Dec       , chain , moved  , 20 Dec afterwards
			MOVED                     , whole , -      , empty
			MOVED                     , whole , w-1    , empty
			MOVED                     , whole , typed-1, empty
			MOVED                     , broken, -      , empty
			MOVED                     , broken, w-1    , empty
			MOVED                     , broken, typed-1, empty
			OLD_WEIGHT                , whole , -      , empty
			OLD_WEIGHT                , whole , w-1    , empty
			OLD_WEIGHT                , whole , typed-1, empty
			OLD_WEIGHT                , broken, -      , empty
			OLD_WEIGHT                , broken, w-1    , empty
			OLD_WEIGHT                , broken, typed-1, empty
			MOVED_THEN_NEW_WEIGHT     , whole , -      , 79.0
			MOVED_THEN_NEW_WEIGHT     , whole , w-9    , empty
			MOVED_THEN_NEW_WEIGHT     , whole , w-1    , 79.0
			MOVED_THEN_NEW_WEIGHT     , broken, -      , 79.0
			MOVED_THEN_NEW_WEIGHT     , broken, w-9    , empty
			MOVED_THEN_NEW_WEIGHT     , broken, w-1    , 79.0
			MOVED_THEN_NEW_WEIGHT     , whole , typed-1, 79.0
			MOVED_THEN_NEW_WEIGHT     , broken, typed-1, 79.0
			REPLACED_BY_NEW_WEIGHT    , whole , -      , empty
			REPLACED_BY_NEW_WEIGHT    , whole , w-9    , empty
			REPLACED_BY_NEW_WEIGHT    , whole , w-1    , empty
			REPLACED_BY_NEW_WEIGHT    , broken, -      , empty
			REPLACED_BY_NEW_WEIGHT    , broken, w-9    , empty
			REPLACED_BY_NEW_WEIGHT    , broken, w-1    , empty
			REMOVED                   , whole , -      , gone
			REMOVED                   , whole , w-1    , gone
			REMOVED                   , broken, -      , gone
			REMOVED                   , broken, w-1    , gone
			REMOVED_THEN_NEW_WEIGHT   , whole , w-1    , gone
			REMOVED_THEN_NEW_WEIGHT   , broken, w-1    , gone
			REPLACED_THEN_MOVED       , whole , w-1    , empty
			REPLACED_THEN_MOVED       , broken, w-1    , empty
			REPLACED_MOVED_NEW_WEIGHT , whole , w-1    , 78.0
			REPLACED_MOVED_NEW_WEIGHT , broken, w-1    , 78.0
			REPLACED_THEN_REMOVED     , whole , w-1    , gone
			REPLACED_THEN_REMOVED     , broken, w-1    , gone
			REPLACED_REMOVED_NEW      , whole , w-1    , gone
			REPLACED_REMOVED_NEW      , broken, w-1    , gone
			MOVED_NEW_WEIGHT_REMOVED  , whole , w-9    , gone
			MOVED_NEW_WEIGHT_REMOVED  , broken, w-9    , gone
			MOVED_NEW_WEIGHT_ELSEWHERE, whole , w-9    , gone
			MOVED_NEW_WEIGHT_ELSEWHERE, broken, w-9    , gone
			MOVED_NEW_WEIGHT_ELSEWHERE, whole , w-1    , empty
			MOVED_NEW_WEIGHT_ELSEWHERE, broken, w-1    , empty
			OLD_WEIGHT                , whole , erased , gone
			OLD_WEIGHT                , broken, erased , gone
			""")
	void theOldDateOfAMoveIsFreedOnceAndOnlyOfTheWeightThatWasMoved(OldDate oldDate, String chain, String moved,
			String afterwards) {
		arrange(oldDate);
		List<String> before = listed();
		boolean broken = chain.equals("broken");
		String after = this.weighIns.records.containsKey("m-1") ? "m-1" : "w-1";
		Map<String, Object> next = with(with(after(broken ? "lost-1" : after, weighIn("m-3", december(21), 81)),
				"unanswered", broken), "moved", moved);

		if (afterwards.equals("gone")) {
			refused(post(next), "gone");
			assertThat(listed()).isEqualTo(before);
			return;
		}
		post(next).isCreated();
		List<String> saved = listed();
		assertThat(saved).contains("2026-12-21 81.0", "2026-12-13 81.6");
		assertThat(saved.stream().filter(line -> line.startsWith("2026-12-20")).toList())
			.isEqualTo(afterwards.equals("empty") ? List.of() : List.of("2026-12-20 " + afterwards));
		post(next).isOk();
		assertThat(listed()).isEqualTo(saved);
	}

	enum OldDate {

		MOVED, OLD_WEIGHT, MOVED_THEN_NEW_WEIGHT, REPLACED_BY_NEW_WEIGHT, REMOVED, REMOVED_THEN_NEW_WEIGHT,
		MOVED_NEW_WEIGHT_REMOVED, MOVED_NEW_WEIGHT_ELSEWHERE, REPLACED_THEN_MOVED, REPLACED_MOVED_NEW_WEIGHT,
		REPLACED_THEN_REMOVED, REPLACED_REMOVED_NEW

	}

	private void arrange(OldDate oldDate) {
		post(weighIn("w-1", december(20), 80)).isCreated();
		switch (oldDate) {
			case OLD_WEIGHT -> {
			}
			case REPLACED_BY_NEW_WEIGHT -> post(weighIn("w-9", december(20), 79)).isCreated();
			case REPLACED_THEN_MOVED -> replaceThenMove();
			case REPLACED_MOVED_NEW_WEIGHT -> {
				replaceThenMove();
				post(weighIn("w-10", december(20), 78)).isCreated();
			}
			case REPLACED_THEN_REMOVED -> {
				post(weighIn("w-9", december(20), 79)).isCreated();
				delete(december(20), "r-1").isNoContent();
			}
			case REPLACED_REMOVED_NEW -> {
				post(weighIn("w-9", december(20), 79)).isCreated();
				delete(december(20), "r-1").isNoContent();
				post(weighIn("w-10", december(20), 78)).isCreated();
			}
			case REMOVED -> delete(december(20), "r-1").isNoContent();
			case REMOVED_THEN_NEW_WEIGHT -> {
				delete(december(20), "r-1").isNoContent();
				post(weighIn("w-9", december(20), 79)).isCreated();
			}
			case MOVED -> firstMove();
			case MOVED_THEN_NEW_WEIGHT -> {
				firstMove();
				post(weighIn("w-9", december(20), 79)).isCreated();
			}
			case MOVED_NEW_WEIGHT_REMOVED -> {
				firstMove();
				post(weighIn("w-9", december(20), 79)).isCreated();
				delete(december(20), "r-1").isNoContent();
			}
			case MOVED_NEW_WEIGHT_ELSEWHERE -> {
				firstMove();
				post(weighIn("w-9", december(20), 79)).isCreated();
				post(with(with(weighIn("t-1", december(25), 79), "movedFrom", december(20)), "after", "w-9"))
					.isCreated();
			}
		}
	}

	private void replaceThenMove() {
		post(weighIn("w-9", december(20), 79)).isCreated();
		post(moveFromTheOldList()).isCreated();
	}

	private static Map<String, Object> moveFromTheOldList() {
		return with(with(with(weighIn("m-1", december(21), 80.5), "movedFrom", december(20)), "after", "w-1"), "moved",
				"w-1");
	}

	@ParameterizedTest
	@CsvSource(nullValues = "-", value = { "-", "w-1" })
	void aMoveFromTheListReadBeforeACorrectionFreesTheOldDate(String after) {
		post(weighIn("w-1", december(20), 80)).isCreated();
		post(with(weighIn("c-1", december(20), 80.5), "after", after)).isCreated();

		post(moveFromTheOldList()).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 80.5", "2026-12-13 81.6");
		post(moveFromTheOldList()).isOk();

		post(with(after("m-1", weighIn("m-2", december(21), 81)), "moved", "w-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-13 81.6");
	}

	@Test
	void theWeighInAfterALostMoveFromTheListReadBeforeACorrectionFreesTheOldDate() {
		post(weighIn("w-1", december(20), 80)).isCreated();
		post(weighIn("c-1", december(20), 80.5)).isCreated();

		post(with(after("m-1", weighIn("m-2", december(21), 81)), "moved", "w-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-13 81.6");
	}

	@Test
	void aWeightMadeAfterTheMoveButSentBeforeItStays() {
		post(weighIn("w-1", december(20), 80)).isCreated();
		this.nutrition.now = this.nutrition.now.plus(Duration.ofHours(1));
		post(weighIn("w-9", december(20), 79)).isCreated();

		post(with(moveFromTheOldList(), "ageMs", Duration.ofMinutes(30).toMillis())).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 80.5", "2026-12-20 79.0", "2026-12-13 81.6");

		post(with(after("m-1", weighIn("m-2", december(21), 81)), "moved", "w-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 81.0", "2026-12-20 79.0", "2026-12-13 81.6");
	}

	private void firstMove() {
		post(with(with(weighIn("m-1", december(21), 80), "movedFrom", december(20)), "after", "w-1")).isCreated();
	}

	@ParameterizedTest
	@CsvSource(nullValues = "-", value = { "-", "b-1" })
	void aWeighInMovedBackAndForthStandsOnOneDate(String moved) {
		post(weighIn("w-1", december(20), 80)).isCreated();
		firstMove();
		post(with(with(weighIn("b-1", december(20), 80), "movedFrom", december(21)), "after", "m-1")).isCreated();
		assertThat(listed()).containsExactly("2026-12-20 80.0", "2026-12-13 81.6");

		Map<String, Object> again = with(
				with(with(weighIn("b-2", december(21), 80), "movedFrom", december(20)), "after", "b-1"), "moved",
				moved);
		post(again).isCreated();
		assertThat(listed()).containsExactly("2026-12-21 80.0", "2026-12-13 81.6");
	}

	@ParameterizedTest
	@CsvSource(nullValues = "-", value = { "-", "b-1" })
	void aWeighInMovedBackAndThenRemovedIsNotMovedAgain(String moved) {
		post(weighIn("w-1", december(20), 80)).isCreated();
		firstMove();
		post(with(with(weighIn("b-1", december(20), 80), "movedFrom", december(21)), "after", "m-1")).isCreated();
		delete(december(20), "r-1").isNoContent();

		refused(post(with(with(with(weighIn("b-2", december(21), 80), "movedFrom", december(20)), "after", "b-1"),
				"moved", moved)), "gone");
		assertThat(listed()).containsExactly("2026-12-13 81.6");
	}

	@Test
	void theSameIdSentTwiceSavesOnceAndSaysTheSame() {
		Map<String, Object> past = weighIn("w-1", december(20), 81);
		changed(post(past), "2026-12-20..2026-12-29");
		post(weighIn("w-2", december(20), 80)).isCreated();

		post(past).isOk()
			.expectBody()
			.json("{\"id\": \"w-1\", \"changed\": [{\"from\": \"2026-12-20\", \"to\": \"2026-12-29\"}]}",
					JsonCompareMode.STRICT);
		refused(post(with(past, "kg", 82)), "id");
		refused(post(with(past, "date", december(21))), "id");
		assertThat(this.weighIns.records).containsOnlyKeys("w-1", "w-2");
	}

	@Test
	void ofTwoDevicesTheEntryMadeLastCountsWheneverItArrives() {
		post(weighIn("tablet", TODAY, 80)).isCreated();
		changed(post(with(weighIn("phone", TODAY, 79), "ageMs", 7_200_000)));

		assertThat(listed()).containsExactly("2026-12-30 80.0", "2026-12-13 81.6");
		assertThat(this.weighIns.records).containsOnlyKeys("tablet", "phone");
	}

	@Test
	void signedOutIsRefused() {
		this.client.get().uri("/api/nutrition/weigh-ins").exchange().expectStatus().isUnauthorized();
	}

}
