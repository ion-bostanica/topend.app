package app.topend.api.wearable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;

import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import app.topend.api.wearable.adapter.in.web.WatchDaysController;
import app.topend.api.wearable.adapter.out.garmin.FakeGarmin;
import app.topend.api.wearable.adapter.out.garmin.GarminClient;
import app.topend.api.wearable.application.WatchDaysService;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.application.WatchRecords.Piece;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState.End;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The addresses of the days with the real use cases; Garmin, the stores and the profile are replaced. */
@WebFluxTest(WatchDaysController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class, GarminControllerTest.Watch.class,
		WatchDaysControllerTest.Days.class })
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class WatchDaysControllerTest {

	static final Path FIXTURE = Path.of("../web/tests/fixtures/sleep-days.json");

	static final LocalDate TODAY = GarminControllerTest.TODAY;

	static final LocalDate FIRST = GarminControllerTest.FIRST;

	static final int RESTING = 58;

	@TestConfiguration
	static class Days {

		@Bean
		WatchDaysUseCase watchDays(GarminControllerTest.Watch watch) {
			return new WatchDaysService(watch.stores.dayStore, watch.stores.activityStore, () -> watch.zone);
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	GarminControllerTest.Watch watch;

	private final JsonMapper json = JsonMapper.builder().build();

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin()
				.idToken(token -> token.subject(GarminControllerTest.OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions read(Object from, Object to) {
		return owner().get().uri("/api/wearable/days?from={from}&to={to}", from, to).exchange().expectStatus();
	}

	private String days(LocalDate from, LocalDate to) {
		return new String(read(from, to).isOk().expectBody().returnResult().getResponseBodyContent());
	}

	private StatusAssertions fetch(Object date) {
		return owner().post().uri("/api/wearable/days/{date}/fetch", date).exchange().expectStatus();
	}

	private static void problem(StatusAssertions status, int expected, String code) {
		status.isEqualTo(expected).expectBody().json("{\"code\": \"" + code + "\"}", JsonCompareMode.STRICT);
	}

	private void connected() {
		this.watch.control.connect(new WatchKey(GarminControllerTest.KEY), GarminControllerTest.LAST, FIRST).block();
	}

	private void ended(Trouble trouble, Instant againAt) {
		this.watch.control
			.ended(this.watch.gate.pass().block(), new End(trouble, Set.of(), againAt, null, TODAY))
			.block();
	}

	private <T> T part(JsonNode entry, String name, Class<T> type) {
		return entry.get(name).isNull() ? null : this.json.treeToValue(entry.get(name), type);
	}

	/** Saves a day of the fixture as Garmin gives it, with the resting part in the energy. */
	private void save(JsonNode entry) {
		LocalDate date = LocalDate.parse(entry.get("date").asString());
		Instant savedAt = part(entry, "savedAt", Instant.class);
		WatchDay day = new WatchDay(date, part(entry, "night", Night.class), part(entry, "napMin", Integer.class),
				part(entry, "hrv", Hrv.class), part(entry, "bodyBattery", BodyBattery.class),
				part(entry, "restingHeartRate", Integer.class));
		this.watch.stores.dayStore
			.save(List.of(new SavedDay(day, true, entry.get("complete").asBoolean(), savedAt, false)))
			.block();
		entry.get("activities").forEach(each -> {
			Instant start = part(each, "start", Instant.class);
			Activity activity = new Activity(each.get("id").asString(), each.get("kind").asString(), start,
					start.atZone(ZoneId.of("Europe/Berlin")).toLocalDateTime(), part(each, "seconds", Long.class),
					part(each, "meters", Double.class), part(each, "kcal", Integer.class) + RESTING, RESTING,
					part(each, "averageHeartRate", Integer.class), part(each, "highestHeartRate", Integer.class),
					part(each, "load", Double.class), part(each, "aerobicEffect", Double.class),
					part(each, "anaerobicEffect", Double.class), part(each, "effectLabel", String.class));
			this.watch.stores.activityStore.save(List.of(new SavedActivity(activity, savedAt))).block();
		});
	}

	@Test
	void theAnswersAreTheOnesTheAppIsTestedWith() throws Exception {
		JsonNode fixture = this.json.readTree(Files.readString(FIXTURE));
		fixture.forEach(range -> range.forEach(entry -> {
			if (!entry.get("savedAt").isNull()) {
				save(entry);
			}
		}));

		fixture.propertyStream().forEach(range -> {
			LocalDate from = LocalDate.parse(range.getValue().get(0).get("date").asString());
			LocalDate to = from.plusDays(range.getValue().size() - 1);
			assertThat(this.json.readTree(days(from, to))).as(range.getKey()).isEqualTo(range.getValue());
		});
	}

	@Test
	void eachOfSevenDaysHasItsOwnEntryAlsoWithoutANightAWatchOrAFetch() throws Exception {
		JsonNode whole = this.json.readTree(Files.readString(FIXTURE)).get("week").get(4);
		save(whole);
		LocalDate from = LocalDate.parse(whole.get("date").asString()).minusDays(4);
		Instant savedAt = Instant.parse("2026-12-27T06:05:00Z");
		this.watch.stores.dayStore
			.save(List.of(
					new SavedDay(new WatchDay(from.plusDays(1), null, null, null, null, 54), true, true, savedAt, false),
					new SavedDay(WatchDay.empty(from.plusDays(2)), false, true, savedAt, false)))
			.block();

		JsonNode answer = this.json.readTree(days(from, from.plusDays(6)));

		assertThat(answer.valueStream().map(entry -> entry.get("date").asString()).toList())
			.isEqualTo(from.datesUntil(from.plusDays(7)).map(LocalDate::toString).toList());
		assertThat(answer.get(4)).isEqualTo(whole);
		assertThat(answer.get(1).get("night").isNull()).isTrue();
		assertThat(answer.get(1).get("restingHeartRate").asInt()).isEqualTo(54);
		assertThat(answer.get(2).get("restingHeartRate").isNull()).isTrue();
		assertThat(answer.get(2).get("savedAt").asString()).isEqualTo(savedAt.toString());
		assertThat(answer.get(0).get("savedAt").isNull()).isTrue();
		assertThat(answer.get(0).get("complete").asBoolean()).isFalse();
		assertThat(answer.get(0).get("activities").size()).isZero();
	}

	@Test
	void aRangeHasOneToThirtyOneDays() {
		read(TODAY.minusDays(30), TODAY).isOk().expectBody().jsonPath("$.length()").isEqualTo(31);
		read(TODAY.minusDays(31), TODAY).isBadRequest();
		read(TODAY, TODAY.minusDays(1)).isBadRequest();
		read("x", TODAY).isBadRequest();
	}

	@Test
	void aDayAskedForAgainIsNamedInTheAnswer() {
		connected();
		fetch(TODAY.minusDays(4)).isEqualTo(202)
			.expectBody()
			.jsonPath("$.running")
			.isEqualTo(true)
			.jsonPath("$.fetching")
			.isEqualTo(List.of("2026-12-24"));
		fetch(FIRST).isEqualTo(202)
			.expectBody()
			.jsonPath("$.fetching")
			.isEqualTo(List.of("2026-12-24", FIRST.toString()));
		fetch(TODAY).isEqualTo(202);
	}

	@Test
	void aDayThatCannotBeFetchedSaysWhy() {
		problem(fetch(TODAY), 409, "notConnected");
		connected();
		problem(fetch(TODAY.plusDays(1)), 422, "date");
		problem(fetch(FIRST.minusDays(1)), 422, "date");
		ended(Trouble.refused, null);
		problem(fetch(TODAY), 409, "refused");
		ended(Trouble.limited, GarminControllerTest.NOW.plusSeconds(1));
		problem(fetch(TODAY), 409, "limited");
		this.watch.control.stopForErase(false).block();
		problem(fetch(TODAY), 409, "stopped");
	}

	@Test
	void withoutAProfileThereIsNoDay() {
		connected();
		this.watch.zone = Mono.empty();
		problem(read(TODAY, TODAY), 409, "noZone");
		problem(fetch(TODAY), 409, "noZone");
	}

	@Test
	void noAnswerHoldsTheKeyAPlaceOrAName() {
		try (FakeGarmin garmin = new FakeGarmin()) {
			WatchKey key = new WatchKey(FakeGarmin.KEY);
			this.watch.control.connect(key, TODAY, FIRST).block();
			WatchSource.Read read = (WatchSource.Read) new GarminClient(garmin.url(), this.json)
				.read(key, TODAY.minusDays(1), TODAY, TODAY)
				.block();
			new WatchRecords(this.watch.stores.dayStore, this.watch.stores.activityStore, this.watch.gate,
					Clock.systemUTC())
				.save(this.watch.gate.pass().block(), new Piece(TODAY.minusDays(1), TODAY, TODAY, read.reading()))
				.block();
		}

		String answers = days(TODAY.minusDays(1), TODAY)
				+ new String(fetch(TODAY).isEqualTo(202).expectBody().returnResult().getResponseBodyContent());

		assertThat(answers).contains("\"kind\":\"running\"", "\"kcal\":554").doesNotContain(FakeGarmin.KEY);
		assertThat(answers).doesNotContain(FakeGarmin.PERSONAL);
	}

	@ParameterizedTest
	@ValueSource(strings = { "GET", "POST" })
	void everyAddressIsForTheOwner(String method) {
		this.client.mutateWith(SecurityMockServerConfigurers.csrf())
			.method(HttpMethod.valueOf(method))
			.uri(method.equals("GET") ? "/api/wearable/days?from=2026-12-28&to=2026-12-28"
					: "/api/wearable/days/2026-12-28/fetch")
			.exchange()
			.expectStatus()
			.isUnauthorized();
	}

	@Test
	void aFetchNeedsTheCsrfToken() {
		this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin()
				.idToken(token -> token.subject(GarminControllerTest.OWNER_SUB)))
			.post()
			.uri("/api/wearable/days/2026-12-28/fetch")
			.exchange()
			.expectStatus()
			.isForbidden();
	}

}
