package app.topend.api.goals;

import java.time.Instant;
import java.time.InstantSource;
import java.time.ZoneId;
import java.time.ZoneOffset;

import app.topend.api.goals.adapter.in.web.GoalsController;
import app.topend.api.goals.adapter.in.web.HabitsController;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.Tick;
import app.topend.api.goals.domain.TypedNumber;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** Every address that writes, with the real use cases behind it; only the stores and the profile are replaced. */
@WebFluxTest({ GoalsController.class, HabitsController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class, GoalsControllerTest.Goals.class })
class GoalsControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	static final String BENCH = """
			{"measure": "typed", "name": "Bench press", "unit": "kg", "type": "reach", "start": 80, "target": 95,
			 "end": "2027-03-24", "author": "somebody else"}""";

	static final String YOGA = """
			{"measure": "training", "kind": "yoga", "how": "sessions", "way": "week", "op": "least", "amount": 3}""";

	static final String READ = """
			{"measure": "tick", "text": "Read", "days": 5}""";

	@TestConfiguration
	static class Goals {

		final InMemoryRecordStore<GoalVersion> goals = InMemoryRecordStore.ofVersions();

		final InMemoryRecordStore<TypedNumber> numbers = InMemoryRecordStore.ofEntries();

		final InMemoryRecordStore<HabitVersion> habits = InMemoryRecordStore.ofVersions();

		final InMemoryRecordStore<Tick> ticks = InMemoryRecordStore.ofEntries();

		final InMemoryRecordStore<Session> sessions = InMemoryRecordStore.ofEntries();

		final InMemoryOrderStore orders = new InMemoryOrderStore();

		final OwnerZone owner = () -> this.zone;

		final InstantSource clock = () -> NOW;

		Mono<ZoneId> zone;

		@Bean
		GoalsService goalsService() {
			return new GoalsService(this.goals, this.numbers, this.orders, this.owner,
					this.clock.withZone(ZoneOffset.UTC));
		}

		@Bean
		StandingsUseCase standings() {
			return Mockito.mock(StandingsUseCase.class);
		}

		@Bean
		HabitsService habitsService() {
			return new HabitsService(this.habits, this.ticks, this.sessions, this.orders, this.owner,
					this.clock.withZone(ZoneOffset.UTC));
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	Goals saved;

	@BeforeEach
	void empty() {
		this.saved.goals.records.clear();
		this.saved.numbers.records.clear();
		this.saved.habits.records.clear();
		this.saved.ticks.records.clear();
		this.saved.sessions.records.clear();
		this.saved.orders.orders.clear();
		this.saved.zone = Mono.just(ZoneId.of("Europe/Berlin"));
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions send(HttpMethod method, String path, String body) {
		return owner().method(method)
			.uri("/api" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body)
			.exchange()
			.expectStatus();
	}

	private StatusAssertions post(String path, String body) {
		return send(HttpMethod.POST, path, body);
	}

	private StatusAssertions create(String list, String id, String version) {
		return post("/" + list, """
				{"id": "%1$s", "versionId": "%1$s-1", "version": %2$s}""".formatted(id, version));
	}

	private StatusAssertions remove(String path) {
		return owner().delete().uri("/api" + path).exchange().expectStatus();
	}

	private static void answers(StatusAssertions status, int code, String body) {
		status.isEqualTo(code).expectBody().json(body, JsonCompareMode.STRICT);
	}

	@Test
	void aGoalIsMadeChangedOrderedEndedAndRemoved() {
		answers(create("goals", "g", BENCH), 201, "{\"id\": \"g\", \"versionId\": \"g-1\"}");
		answers(create("goals", "g", BENCH), 200, "{\"id\": \"g\", \"versionId\": \"g-1\"}");
		answers(post("/goals/g/versions", """
				{"versionId": "g-2", "version": {"name": "Bench", "start": 82.5, "target": 100, "end": "2027-04-24"}}"""),
				201, "{\"id\": \"g\", \"versionId\": \"g-2\"}");
		send(HttpMethod.PUT, "/goals/order", "{\"ids\": [\"g\"]}").isNoContent();
		answers(send(HttpMethod.PUT, "/goals/order", "{\"ids\": []}"), 422, "{\"code\": \"ids\"}");
		answers(post("/goals/g/end", "{\"versionId\": \"g-3\", \"reason\": \"finished\"}"), 201,
				"{\"id\": \"g\", \"versionId\": \"g-3\"}");
		remove("/goals/g?versionId=g-4").isNoContent();
		remove("/goals/g?versionId=g-5").isNoContent();

		assertThat(this.saved.goals.records).containsOnlyKeys("g-1", "g-2", "g-3", "g-4");
		assertThat(this.saved.goals.records.values()).extracting(GoalVersion::author).containsOnly(OWNER_SUB);
	}

	@Test
	void aHabitIsMadeChangedOrderedEndedAndRemoved() {
		answers(create("habits", "h", YOGA), 201, "{\"id\": \"h\", \"versionId\": \"h-1\"}");
		answers(post("/habits/h/versions", """
				{"versionId": "h-2", "version": {"from": "2027-01-04", "way": "week", "op": "least", "amount": 4}}"""),
				201, "{\"id\": \"h\", \"versionId\": \"h-2\"}");
		send(HttpMethod.PUT, "/habits/order", "{\"ids\": [\"h\"]}").isNoContent();
		answers(post("/habits/h/end", "{\"versionId\": \"h-3\", \"reason\": \"stopped\"}"), 201,
				"{\"id\": \"h\", \"versionId\": \"h-3\"}");
		remove("/habits/h?versionId=h-4").isNoContent();

		assertThat(this.saved.habits.records).containsOnlyKeys("h-1", "h-2", "h-3", "h-4");
	}

	@Test
	void entriesAnswer201AndARepeatedOne200() {
		create("goals", "g", BENCH).isCreated();
		create("habits", "y", YOGA).isCreated();
		create("habits", "r", READ).isCreated();

		String number = "{\"id\": \"n1\", \"date\": \"2026-12-29\", \"value\": 82.5, \"ageMs\": 1000}";
		answers(post("/goals/g/numbers", number), 201, "{\"id\": \"n1\"}");
		answers(post("/goals/g/numbers", number), 200, "{\"id\": \"n1\"}");
		String tick = "{\"id\": \"t1\", \"date\": \"2026-12-30\"}";
		answers(post("/habits/r/ticks", tick), 201, "{\"id\": \"t1\"}");
		answers(post("/habits/r/ticks", tick), 200, "{\"id\": \"t1\"}");
		String session = "{\"id\": \"s1\", \"date\": \"2026-12-30\", \"minutes\": 45}";
		answers(post("/habits/y/sessions", session), 201, "{\"id\": \"s1\"}");
		answers(post("/habits/y/sessions", session), 200, "{\"id\": \"s1\"}");

		assertThat(this.saved.numbers.records.get("n1").madeAt()).isEqualTo(NOW.minusSeconds(1));
		assertThat(this.saved.ticks.records.get("t1").author()).isEqualTo(OWNER_SUB);
	}

	@Test
	void whatCannotBeSavedAnswers422WithItsCode() {
		answers(create("goals", "g", "{\"measure\": \"training\"}"), 422, "{\"code\": \"kind\"}");
		answers(create("habits", "h", "{\"measure\": \"tick\"}"), 422, "{\"code\": \"text\"}");
		answers(post("/habits/h/ticks", "{\"id\": \"t\", \"date\": \"2026-12-30\"}"), 422, "{\"code\": \"gone\"}");
		create("habits", "r", READ).isCreated();
		answers(post("/habits/r/ticks", "{\"id\": \"t\", \"date\": \"2026-12-31\"}"), 422, "{\"code\": \"ahead\"}");
	}

	@Test
	void withoutAProfileEveryAddressAnswers409() {
		this.saved.zone = Mono.empty();

		answers(create("goals", "g", BENCH), 409, "{\"code\": \"noZone\"}");
		answers(create("habits", "h", READ), 409, "{\"code\": \"noZone\"}");
		answers(send(HttpMethod.PUT, "/goals/order", "{\"ids\": []}"), 409, "{\"code\": \"noZone\"}");
		remove("/goals/g?versionId=g-2").isEqualTo(409);
	}

	@Test
	void onlyTheSignedInOwnerWithTheCsrfHeaderCanWrite() {
		this.client.mutateWith(SecurityMockServerConfigurers.csrf())
			.post()
			.uri("/api/goals")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{}")
			.exchange()
			.expectStatus()
			.isUnauthorized();
		this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.post()
			.uri("/api/habits")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{}")
			.exchange()
			.expectStatus()
			.isForbidden();
	}

}
