package app.topend.api.wearable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import app.topend.api.wearable.adapter.in.web.GarminController;
import app.topend.api.wearable.application.SyncControl;
import app.topend.api.wearable.application.SyncGate;
import app.topend.api.wearable.application.SyncRun;
import app.topend.api.wearable.application.SyncService;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.application.port.in.SyncUseCase.WhyStopped;
import app.topend.api.wearable.application.port.out.OwnerZone;
import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState.End;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The Garmin addresses with the real use case; Garmin, the stores and the profile are replaced. */
@WebFluxTest(GarminController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class, GarminControllerTest.Watch.class })
@TestPropertySource(properties = { "logging.level.org.springframework.web=DEBUG",
		"logging.level.org.springframework.http=DEBUG" })
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
@ExtendWith(OutputCaptureExtension.class)
class GarminControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final String KEY = "secret-key-4711";

	/** 13:30 in the owner's zone. */
	static final Instant NOW = Instant.parse("2026-12-28T12:30:00Z");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 28);

	static final LocalDate FIRST = LocalDate.of(2025, 12, 28);

	static final LocalDate LAST = LocalDate.of(2027, 12, 1);

	static final Instant WORKED = Instant.parse("2026-12-28T06:00:12Z");

	static final Path FIXTURE = Path.of("../web/tests/fixtures/garmin.json");

	@TestConfiguration
	static class Watch {

		final InMemoryWatch stores = new InMemoryWatch();

		Mono<ZoneId> zone = Mono.just(ZoneId.of("Europe/Berlin"));

		WatchSource.Check check = new WatchSource.Accepted();

		final SyncGate gate = new SyncGate(this.stores.stateStore);

		final SyncControl control = new SyncControl(this.stores.stateStore, this.stores.dayStore, this.gate);

		SyncService sync;

		@Bean
		SyncService syncService() {
			InstantSource clock = () -> NOW;
			OwnerZone owner = () -> this.zone;
			WatchSource source = new WatchSource() {

				@Override
				public Mono<Check> check(WatchKey key) {
					return Mono.fromSupplier(() -> Watch.this.check);
				}

				@Override
				public Mono<Answer> read(WatchKey key, LocalDate from, LocalDate to, LocalDate today) {
					return Mono.never();
				}

				@Override
				public Mono<Levels> levels(WatchKey key, List<Gap> gaps) {
					return Mono.never();
				}

			};
			WatchRecords records = new WatchRecords(this.stores.dayStore, this.stores.activityStore, this.gate,
					clock.withZone(ZoneOffset.UTC));
			SyncRun run = new SyncRun(this.control, this.gate, records, source, owner, clock.withZone(ZoneOffset.UTC),
					Duration.ZERO);
			this.sync = new SyncService(this.control, run, records, source, owner, clock.withZone(ZoneOffset.UTC));
			return this.sync;
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	Watch watch;

	private final JsonMapper json = JsonMapper.builder().build();

	private final Map<String, String> answers = new LinkedHashMap<>();

	@BeforeEach
	void forget() {
		this.answers.clear();
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions post(String path, String body) {
		return owner().post()
			.uri("/api/wearable/garmin" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body)
			.exchange()
			.expectStatus();
	}

	private StatusAssertions enter(Object key, Object lastDay, Object firstDay) {
		Map<String, Object> body = new LinkedHashMap<>();
		body.put("key", key);
		body.put("lastDay", lastDay);
		body.put("firstDay", firstDay);
		body.values().removeIf(value -> value == null);
		return post("/key", this.json.writeValueAsString(body));
	}

	private static void problem(StatusAssertions status, int expected, String code) {
		status.isEqualTo(expected).expectBody().json("{\"code\": \"" + code + "\"}", JsonCompareMode.STRICT);
	}

	private String state() {
		return new String(owner().get()
			.uri("/api/wearable/garmin")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.returnResult()
			.getResponseBodyContent());
	}

	private void connected(LocalDate lastDay) {
		this.watch.control.connect(new WatchKey(KEY), lastDay, FIRST).block();
	}

	private void ended(Trouble trouble, Set<WatchKind> missing, Instant againAt, Instant workedAt) {
		this.watch.control
			.ended(this.watch.gate.pass().block(), new End(trouble, missing, againAt, workedAt, TODAY))
			.block();
	}

	private void saved(LocalDate from) {
		from.datesUntil(TODAY.plusDays(1)).forEach(date -> {
			Instant end = date.atTime(6, 0).toInstant(ZoneOffset.UTC);
			this.watch.stores.days.put(date,
					new SavedDay(new WatchDay(date, new Night(end.minusSeconds(28_800), end, 80, 250, 100, 30, 20, 80),
							null, null, null, 50), true, date.isBefore(TODAY), WORKED, false));
		});
	}

	@Test
	void theAnswersAreTheOnesTheAppIsTestedWith() throws Exception {
		this.answers.put("connect", state());

		saved(FIRST);
		connected(LAST);
		ended(null, Set.of(), null, WORKED);
		this.answers.put("connected", state());
		ended(Trouble.unreachable, Set.of(), Instant.parse("2026-12-28T13:00:12Z"), null);
		this.answers.put("connected-failed", state());
		ended(Trouble.part, Set.of(WatchKind.activities), Instant.parse("2026-12-28T13:00:12Z"), null);
		this.answers.put("connected-part", state());
		ended(Trouble.limited, Set.of(), Instant.parse("2026-12-28T13:05:00Z"), null);
		this.answers.put("connected-limited", state());
		ended(Trouble.refused, Set.of(), null, null);
		this.answers.put("connected-refused", state());
		connected(LocalDate.of(2027, 1, 8));
		this.answers.put("connected-ends", state());
		this.watch.control.removeKey().block();
		this.answers.put("removed", state());

		connected(LAST);
		this.watch.stores.stateStore.stop(StoppedBy.restore, false).block();
		this.answers.put("stopped-restore", state());
		this.watch.stores.days.clear();
		this.watch.control.stopForErase(false).block();
		this.answers.put("stopped", state());

		saved(LocalDate.of(2026, 9, 1));
		connected(LAST);
		post("/sync", "").isEqualTo(202);
		this.answers.put("connected-first", state());

		saved(FIRST);
		this.watch.sync.fetchAgain(LocalDate.of(2026, 11, 18)).block();
		this.answers.put("connected-fetching", state());

		JsonNode fixture = this.json.readTree(Files.readString(FIXTURE));
		assertThat(new HashSet<>(fixture.propertyNames())).isEqualTo(this.answers.keySet());
		this.answers.forEach((name, answer) -> {
			assertThat(this.json.readTree(answer)).as(name).isEqualTo(fixture.get(name));
			assertThat(answer).doesNotContain(KEY);
		});
	}

	@Test
	void connectingSavesTheKeyStartsTheSyncAndShowsTheKeyNowhere(CapturedOutput output) {
		String answer = new String(
				enter("  " + KEY + " ", LAST, FIRST).isOk().expectBody().returnResult().getResponseBodyContent());

		JsonNode state = this.json.readTree(answer);
		assertThat(state.get("connected").asBoolean()).isTrue();
		assertThat(state.get("running").asBoolean()).isTrue();
		assertThat(this.watch.stores.stateStore.key().block()).isEqualTo(new WatchKey(KEY));
		String log = output.getAll()
			.lines()
			.filter(line -> !line.contains("Writing \"{\"key\""))
			.collect(Collectors.joining("\n"));
		assertThat(answer + state() + log).as("all but what this test itself sends")
			.contains("Decoded [[key]]")
			.doesNotContain(KEY);

		owner().delete().uri("/api/wearable/garmin/key").exchange().expectStatus().isNoContent();
		owner().delete().uri("/api/wearable/garmin/key").exchange().expectStatus().isNoContent();
		assertThat(this.watch.stores.stateStore.key().blockOptional()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource(nullValues = "none", value = { "none, 2027-12-01, 2025-12-28, key", "'  ', 2027-12-01, 2025-12-28, key",
			"k, none, 2025-12-28, lastDay", "k, soon, 2025-12-28, lastDay", "k, 2026-12-27, 2025-12-28, lastDay",
			"k, 2027-12-30, 2025-12-28, lastDay", "k, 2027-12-01, none, firstDay", "k, 2027-12-01, '', firstDay",
			"k, 2027-12-01, 2026-12-29, firstDay", "k, 2027-12-01, 1999-12-31, firstDay" })
	void aFieldThatIsMissingOrOutOfRangeIsNamed(String key, String lastDay, String firstDay, String code) {
		problem(enter(key, lastDay, firstDay), 422, code);
		assertThat(this.watch.stores.stateStore.key().blockOptional()).isEmpty();
	}

	@Test
	void theLastPossibleDaysAreTaken() {
		enter(KEY, TODAY.plusDays(366), "2000-01-01").isOk();
		enter(KEY, TODAY, null).isOk();
	}

	@Test
	void aKeyThatIsNotAcceptedChangesNothing() {
		connected(LAST);
		String before = state();
		this.watch.check = new WatchSource.Refused();
		problem(enter("other", LAST, null), 422, "refused");
		this.watch.check = new WatchSource.Unreachable();
		problem(enter("other", LAST, null), 503, "unreachable");

		assertThat(state()).isEqualTo(before);
		assertThat(this.watch.stores.stateStore.key().block()).isEqualTo(new WatchKey(KEY));
	}

	@Test
	void theFirstDayOnlyGoesBackWhileTheSyncIsOn() {
		problem(post("/first-day", "{\"firstDay\": \"2025-01-01\"}"), 409, "notConnected");
		connected(LAST);
		for (String day : List.of("2026-12-29", "1999-12-31", FIRST.toString(), "2026-01-01", "x")) {
			problem(post("/first-day", "{\"firstDay\": \"" + day + "\"}"), 422, "firstDay");
		}
		problem(post("/first-day", "{}"), 422, "firstDay");
		post("/first-day", "{\"firstDay\": \"2025-12-27\"}").isOk().expectBody().jsonPath("$.firstDay")
			.isEqualTo("2025-12-27");

		this.watch.control.stopForErase(false).block();
		problem(post("/sync", ""), 409, "stopped");
		post("/first-day", "{\"firstDay\": \"2026-12-20\"}").isOk().expectBody().jsonPath("$.stoppedBy")
			.isEmpty()
			.jsonPath("$.firstDay")
			.isEqualTo("2026-12-20");
	}

	@Test
	void aSyncThatIsNotPossibleSaysWhy() {
		problem(post("/sync", ""), 409, "notConnected");
		connected(LAST);
		ended(Trouble.refused, Set.of(), null, null);
		problem(post("/sync", ""), 409, "refused");
		ended(Trouble.limited, Set.of(), NOW.plusSeconds(1), null);
		problem(post("/sync", ""), 409, "limited");
		ended(Trouble.limited, Set.of(), NOW, null);
		post("/sync", "").isEqualTo(202).expectBody().jsonPath("$.running").isEqualTo(true);
	}

	@Test
	void withoutAProfileOnlyTheKeyCanBeRemoved() {
		connected(LAST);
		this.watch.zone = Mono.empty();

		problem(owner().get().uri("/api/wearable/garmin").exchange().expectStatus(), 409, "noZone");
		problem(enter(KEY, "x", "x"), 409, "noZone");
		problem(post("/first-day", "{}"), 409, "noZone");
		problem(post("/sync", ""), 409, "noZone");
		owner().delete().uri("/api/wearable/garmin/key").exchange().expectStatus().isNoContent();
		assertThat(this.watch.stores.stateStore.key().blockOptional()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({ "GET, ''", "POST, /key", "DELETE, /key", "POST, /first-day", "POST, /sync" })
	void everyAddressIsForTheOwnerWithTheCsrfToken(String method, String path) {
		String uri = "/api/wearable/garmin" + path;
		this.client.mutateWith(SecurityMockServerConfigurers.csrf())
			.method(HttpMethod.valueOf(method))
			.uri(uri)
			.exchange()
			.expectStatus()
			.isUnauthorized();
		if (!method.equals("GET")) {
			this.client
				.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
				.method(HttpMethod.valueOf(method))
				.uri(uri)
				.exchange()
				.expectStatus()
				.isForbidden();
		}
	}

	@Test
	void whyNothingNewArrivesIsTold() {
		assertThat(this.watch.sync.whyStopped().block()).isEqualTo(WhyStopped.notConnected);

		connected(LAST);
		assertThat(this.watch.sync.whyStopped().block()).isNull();
		ended(Trouble.unreachable, Set.of(), null, null);
		assertThat(this.watch.sync.whyStopped().block()).as("a run that only failed").isNull();
		ended(Trouble.refused, Set.of(), null, null);
		assertThat(this.watch.sync.whyStopped().block()).isEqualTo(WhyStopped.keyRefused);

		this.watch.stores.stateStore.stop(StoppedBy.restore, false).block();
		assertThat(this.watch.sync.whyStopped().block()).isEqualTo(WhyStopped.stopped);
	}

	@Test
	void anErasedWatchSaysSoUntilItsRecordsAreBackOrTheSyncGoesOn() {
		connected(LAST);
		this.watch.control.stopForErase(false).block();
		assertThat(this.watch.sync.whyStopped().block()).isEqualTo(WhyStopped.erased);

		this.watch.stores.activities.put("1", new SavedActivity(new Activity("1", "yoga", NOW,
				TODAY.atTime(12, 0), 60L, null, null, null, null, null, null, null, null, null), NOW));
		assertThat(this.watch.sync.whyStopped().block()).isEqualTo(WhyStopped.stopped);
		this.watch.control.start(FIRST).block();
		assertThat(this.watch.sync.whyStopped().block()).isNull();

		this.watch.stores.activities.clear();
		this.watch.control.stopForErase(true).block();
		assertThat(this.watch.sync.whyStopped().block()).as("the key went with everything").isEqualTo(WhyStopped.erased);
	}

}
