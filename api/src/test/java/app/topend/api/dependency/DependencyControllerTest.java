package app.topend.api.dependency;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.dependency.adapter.in.web.DependencyController;
import app.topend.api.dependency.application.DependencyService;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.Use;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every address over the real use cases, and the answers of {@code web/tests/fixtures/dependency.json},
 * which the tests of the app answer from; every value is invented.
 */
@WebFluxTest(DependencyController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class, DependencyControllerTest.Beans.class })
@ExtendWith(OutputCaptureExtension.class)
class DependencyControllerTest {

	static final Path FIXTURE = Path.of("../web/tests/fixtures/dependency.json");

	static final JsonMapper JSON = JsonMapper.shared();

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final Instant NOW = World.at("2026-12-30T12:00");

	static final World WORLD = new World();

	static final String STOP = """
			{"kind": "stop", "name": "Quuxweed", "unit": "zorkels", "from": "2026-12-01T11:00:00Z", "own": [14],
			 "author": "somebody else"}""";

	@TestConfiguration
	static class Beans {

		@Bean
		DependencyService dependencyService() {
			return WORLD.service;
		}

	}

	@Autowired
	WebTestClient client;

	@BeforeEach
	void empty() {
		WORLD.versions.records.clear();
		WORLD.uses.records.clear();
		WORLD.now = NOW;
		WORLD.zone = World.BERLIN;
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(World.OWNER)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions get(String path) {
		return owner().get().uri("/api/dependency" + path).exchange().expectStatus();
	}

	private StatusAssertions post(String path, String body) {
		return owner().post()
			.uri("/api/dependency" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body)
			.exchange()
			.expectStatus();
	}

	private StatusAssertions delete(String path) {
		return owner().delete().uri("/api/dependency" + path).exchange().expectStatus();
	}

	private static void answers(StatusAssertions status, int code, String body) {
		status.isEqualTo(code).expectBody().json(body, JsonCompareMode.STRICT);
	}

	private JsonNode read(String path) {
		return JSON.readTree(get(path).isOk().expectBody().returnResult().getResponseBody());
	}

	@Test
	void everyAddressAnswersAndNoLogHoldsANameAUnitOrAnAmount(CapturedOutput logs) {
		String track = "{\"id\": \"t\", \"versionId\": \"t-1\", \"version\": %s}".formatted(STOP);
		answers(post("/tracks", track), 201, "{\"id\": \"t\", \"versionId\": \"t-1\"}");
		answers(post("/tracks", track), 200, "{\"id\": \"t\", \"versionId\": \"t-1\"}");
		answers(post("/tracks/t/versions", """
				{"versionId": "t-2", "version": {"name": "Quuxweed too", "unit": "zorkels"}}"""), 201,
				"{\"id\": \"t\", \"versionId\": \"t-2\"}");
		String use = "{\"id\": \"u1\", \"at\": \"2026-12-20T11:00:00Z\", \"amount\": 73.125, \"ageMs\": 1000}";
		answers(post("/tracks/t/uses", use), 201, "{\"id\": \"u1\"}");
		answers(post("/tracks/t/uses", use), 200, "{\"id\": \"u1\"}");
		answers(get("/tracks/t/uses"), 200, "[{\"id\": \"u1\", \"at\": \"2026-12-20T11:00:00Z\", \"amount\": 73.125}]");
		answers(get("/places"), 200, "[{\"id\": \"t\", \"place\": 1, \"takesAmount\": true}]");
		assertThat(read("/tracks").at("/tracks/0/name").asString()).isEqualTo("Quuxweed too");
		answers(post("/tracks/t/uses", "{\"id\": \"u2\", \"at\": \"2026-12-20T11:00:00Z\", \"amount\": -73.125}"), 422,
				"{\"code\": \"amount\"}");
		answers(post("/tracks/t/uses", "{\"id\": \"u2\", \"about\": \"u1\", \"removed\": true}"), 201,
				"{\"id\": \"u2\"}");
		answers(post("/tracks/t/end", "{\"versionId\": \"t-3\"}"), 201, "{\"id\": \"t\", \"versionId\": \"t-3\"}");
		answers(get("/places"), 200, "[]");
		answers(post("/tracks/t/resume", "{\"versionId\": \"t-4\"}"), 201, "{\"id\": \"t\", \"versionId\": \"t-4\"}");
		answers(post("/tracks", "{\"id\": \"b\", \"versionId\": \"b-1\", \"version\": {\"kind\": \"stop\"}}"), 422,
				"{\"code\": \"name\"}");
		byte[] unread = post("/tracks", "{\"id\": \"b\", \"version\": {\"name\": \"Quuxweed\", \"own\": \"zorkels\"}}")
			.isBadRequest()
			.expectBody()
			.returnResult()
			.getResponseBody();
		assertThat(unread == null ? "" : new String(unread)).doesNotContain("Quuxweed", "zorkels");
		delete("/tracks/t?versionId=t-5").isNoContent();
		delete("/tracks/t?versionId=t-6").isNoContent();
		answers(post("/tracks/t/uses", use.replace("u1", "u3")), 422, "{\"code\": \"gone\"}");
		answers(get("/tracks/t/uses"), 404, "{\"code\": \"gone\"}");

		assertThat(logs.getAll()).doesNotContainIgnoringCase("quuxweed").doesNotContain("zorkels", "73.125");
		assertThat(WORLD.versions.records).extracting(TrackVersion::author).containsOnly(World.OWNER);
		assertThat(WORLD.uses.records).extracting(Use::author).containsOnly(World.OWNER);
	}

	@Test
	void theAnswersAreThoseOfTheFixture() throws IOException {
		WORLD.now = at(-140, "08:00");
		WORLD.create("t1", World.stop(local(-140, "08:00")));
		WORLD.now = at(-80, "08:00");
		WORLD.create("t2", World.cut(8, "week"));
		WORLD.now = at(-60, "09:00");
		WORLD.create("t3", new TrackDraft("stop", "Sweets", null, at(-60, "09:00"), List.of(14.0), null, null));
		WORLD.now = at(-30, "18:00");
		WORLD.service.change("t2", "t2-2", World.cut(6, "week"), World.OWNER).block();
		WORLD.now = at(-20, "09:00");
		WORLD.service.end("t3", "t3-2", World.OWNER).block();
		WORLD.now = NOW;
		WORLD.use("t1", "u3", local(-71, "23:05"), null);
		WORLD.use("t1", "u2", local(-64, "19:15"), null);
		WORLD.use("t1", "u1", local(-23, "21:40"), null);
		int[][] drinks = { { 1, 2 }, { 2, 1 }, { 6, 3 }, { 8, 2 }, { 12, 2 }, { 13, 3 }, { 19, 3 }, { 20, 3 }, { 22, 1 },
				{ 26, 4 }, { 27, 2 }, { 33, 4 }, { 34, 4 }, { 40, 5 }, { 41, 4 }, { 47, 6 }, { 48, 3 }, { 54, 5 },
				{ 55, 5 } };
		for (int i = 0; i < drinks.length; i++) {
			WORLD.use("t2", "c" + i, local(-drinks[i][0], "20:00"), (double) drinks[i][1]);
		}

		ObjectNode answers = JSON.createObjectNode();
		answers.set("tracks", read("/tracks"));
		ObjectNode uses = answers.putObject("uses");
		for (String id : new String[] { "t1", "t2", "t3" }) {
			uses.set(id, read("/tracks/" + id + "/uses"));
		}
		answers.set("places", read("/places"));

		assertThat(answers).as(answers.toPrettyString()).isEqualTo(JSON.readTree(Files.readString(FIXTURE)));
	}

	private static String local(int days, String time) {
		return TODAY.plusDays(days) + "T" + time;
	}

	private static Instant at(int days, String time) {
		return World.at(local(days, time));
	}

	@ParameterizedTest
	@ValueSource(strings = { "GET /tracks", "GET /tracks/t/uses", "GET /places", "POST /tracks",
			"POST /tracks/t/versions", "POST /tracks/t/end", "POST /tracks/t/resume", "POST /tracks/t/uses",
			"DELETE /tracks/t?versionId=t-2" })
	void everyAddressIsForTheSignedInOwnerWithAProfile(String call) {
		HttpMethod method = HttpMethod.valueOf(call.split(" ")[0]);
		String path = call.split(" ")[1];
		status(this.client.mutateWith(SecurityMockServerConfigurers.csrf()), method, path).isUnauthorized();
		if (method != HttpMethod.GET) {
			status(this.client.mutateWith(
					SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(World.OWNER))),
					method, path)
				.isForbidden();
		}
		WORLD.zone = null;
		status(owner(), method, path).isEqualTo(409).expectBody().json("{\"code\": \"noZone\"}");
	}

	private static StatusAssertions status(WebTestClient client, HttpMethod method, String path) {
		WebTestClient.RequestBodySpec request = client.method(method).uri("/api/dependency" + path);
		return (method == HttpMethod.POST ? request.contentType(MediaType.APPLICATION_JSON).bodyValue("{}") : request)
			.exchange()
			.expectStatus();
	}

}
