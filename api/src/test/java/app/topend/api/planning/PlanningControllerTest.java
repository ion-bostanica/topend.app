package app.topend.api.planning;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import app.topend.api.planning.adapter.in.web.OverviewController;
import app.topend.api.planning.adapter.in.web.PlanRequestsController;
import app.topend.api.planning.adapter.in.web.PlanRulesController;
import app.topend.api.planning.adapter.in.web.TrainingPlansController;
import app.topend.api.planning.application.OverviewService;
import app.topend.api.planning.application.PlanRulesService;
import app.topend.api.planning.application.PlanWriter;
import app.topend.api.planning.application.TrainingPlansService;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static app.topend.api.planning.World.THU;
import static app.topend.api.planning.World.days;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every address of rules and plans over the real use cases, and the answers of
 * {@code web/tests/fixtures/plan-rules.json}, which the tests of the app answer from.
 */
@WebFluxTest({ OverviewController.class, PlanRequestsController.class, PlanRulesController.class,
		TrainingPlansController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class, PlanningControllerTest.Beans.class })
class PlanningControllerTest {

	static final Path FIXTURE = Path.of("../web/tests/fixtures/plan-rules.json");

	static final JsonMapper JSON = JsonMapper.shared();

	static final World WORLD = new World();

	@TestConfiguration
	static class Beans {

		@Bean
		OverviewService overviewService() {
			return WORLD.overview;
		}

		@Bean
		PlanWriter planWriter() {
			return WORLD.writer;
		}

		@Bean
		PlanRulesService planRulesService() {
			return WORLD.rules;
		}

		@Bean
		TrainingPlansService trainingPlansService() {
			return WORLD.plans;
		}

	}

	@Autowired
	WebTestClient client;

	@BeforeEach
	void empty() {
		WORLD.ruleRecords.clear();
		WORLD.orderRecords.clear();
		WORLD.planRecords.clear();
		WORLD.requestRecords.clear();
		WORLD.named.clear();
		WORLD.hidden = false;
		WORLD.now = World.at(THU, "12:00");
		WORLD.zone = World.BERLIN;
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(World.OWNER)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions send(HttpMethod method, String path, String body) {
		return owner().method(method)
			.uri("/api/planning" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body)
			.exchange()
			.expectStatus();
	}

	private StatusAssertions post(String path, String body) {
		return send(HttpMethod.POST, path, body);
	}

	private StatusAssertions delete(String path) {
		return owner().delete().uri("/api/planning" + path).exchange().expectStatus();
	}

	private JsonNode rules() {
		return read(owner().get().uri("/api/planning/rules").exchange().expectStatus().isOk());
	}

	private static JsonNode read(WebTestClient.ResponseSpec answer) {
		return JSON.readTree(answer.expectBody().returnResult().getResponseBody());
	}

	private static void answers(StatusAssertions status, int code, String body) {
		status.isEqualTo(code).expectBody().json(body, JsonCompareMode.STRICT);
	}

	private void rule(String id, String version) {
		answers(post("/rules", "{\"id\": \"%s\", \"versionId\": \"%s-1\", \"version\": %s}".formatted(id, id, version)),
				201, "{\"id\": \"%s\", \"versionId\": \"%s-1\"}".formatted(id, id));
	}

	@Test
	void theAnswersAreThoseOfTheFixture() throws IOException {
		ObjectNode answers = JSON.createObjectNode();
		answers.set("none", rules());
		rule("r1", "{\"type\": \"hard\", \"author\": \"somebody else\"}");
		rule("r2", "{\"type\": \"rest\", \"least\": 2, \"days\": [\"SUNDAY\"]}");
		rule("r3", "{\"type\": \"most\", \"most\": 5}");
		rule("r4", """
				{"type": "window", "from": "21:00", "to": "07:00",
				 "days": ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"]}""");
		rule("r5", "{\"type\": \"text\", \"text\": \"Long runs on Saturday when the weather allows\"}");
		rule("r6", "{\"type\": \"text\", \"text\": \"Keep Wednesday short. I work late\"}");
		send(HttpMethod.PUT, "/rules/order", "{\"ids\": [\"r1\", \"r2\", \"r5\", \"r3\", \"r4\", \"r6\"]}")
			.isNoContent();
		answers.set("rules", rules());
		answers.set("changed", read(post("/rules/r3/versions",
				"{\"versionId\": \"r3-2\", \"after\": \"r3-0\", \"version\": {\"type\": \"most\", \"most\": 4}}")
			.isEqualTo(409)));
		answers.set("refused",
				read(post("/rules/r3/versions",
						"{\"versionId\": \"r3-2\", \"after\": \"r3-1\", \"version\": {\"type\": \"most\", \"most\": 0}}")
					.isEqualTo(422)));
		String late = """
				[{"date": "2027-01-08", "sessions": [{"start": "21:30", "kind": "Run", "minutes": 40, "effort": "easy",
				  "reason": null, "aim": {"kind": "goal", "id": "run"}}]}]""";
		answers.set("check", read(post("/check", "{\"days\": %s}".formatted(late)).isOk()));
		WORLD.propose("week", PlanKind.week, days(THU, "ERER"));
		answers.set("broken",
				read(post("/plans/week/versions", """
						{"id": "week-2", "after": "week-1", "seen": null, "action": "confirm", "broken": [], "days": %s}"""
					.formatted(late)).isEqualTo(422)));

		assertThat(answers).as(answers.toPrettyString()).isEqualTo(JSON.readTree(Files.readString(FIXTURE)));
	}

	@Test
	void aRuleIsChangedAndRemoved() {
		rule("r3", "{\"type\": \"most\", \"most\": 5}");
		String change = "{\"versionId\": \"r3-2\", \"after\": \"r3-1\", \"version\": {\"type\": \"most\", \"most\": 4}}";
		answers(post("/rules/r3/versions", change), 201, "{\"id\": \"r3\", \"versionId\": \"r3-2\"}");
		answers(post("/rules/r3/versions", change), 200, "{\"id\": \"r3\", \"versionId\": \"r3-2\"}");
		assertThat(rules().at("/rules/0/words").asString()).isEqualTo("At most 4 sessions a week");
		delete("/rules/r3?versionId=r3-3&after=r3-1").isEqualTo(409);
		delete("/rules/r3?versionId=r3-3&after=r3-2").isNoContent();
		answers(delete("/rules/x?versionId=x-3&after=x-2"), 404, "{\"code\": \"gone\"}");
		assertThat(rules().at("/rules")).isEmpty();
		assertThat(WORLD.ruleRecords).extracting(RuleVersion::author).containsOnly(World.OWNER);
	}

	@Test
	void aPlanIsConfirmedAndASaveOverAnotherOneIsRefusedWithTheTime() {
		WORLD.propose("week", PlanKind.week, days(THU, "ERER"));
		String confirm = """
				{"id": "week-2", "after": "week-1", "seen": null, "action": "confirm", "author": "somebody else"}""";
		answers(post("/plans/week/versions", confirm), 201, "{\"id\": \"week\", \"versionId\": \"week-2\"}");
		answers(post("/plans/week/versions", confirm), 200, "{\"id\": \"week\", \"versionId\": \"week-2\"}");
		answers(post("/plans/week/versions", confirm.replace("week-2", "week-3")), 409,
				"{\"code\": \"changed\", \"at\": \"%s\"}".formatted(WORLD.planRecords.getLast().savedAt()));
		answers(post("/plans/other/versions", confirm), 422, "{\"code\": \"id\"}");
		answers(post("/plans/other/versions", confirm.replace("week-2", "week-3")), 404, "{\"code\": \"gone\"}");
		assertThat(WORLD.planRecords).hasSize(2).extracting(TrainingPlanVersion::author).containsOnly(World.OWNER);
	}

	@Test
	void aPlanIsAskedForOnceAndShowsAsRunning() {
		WORLD.named.add(new Named(new Aim(Aim.Kind.goal, "run"), true, "Run", "typed", null, null, "km", null, null, null,
				null));
		String answer = "{\"id\": \"q-1\", \"first\": \"2027-01-07\", \"last\": \"2027-01-10\", \"askedAt\": \"%s\"}"
			.formatted(WORLD.now);
		answers(post("/requests", "{\"id\": \"q-1\", \"kind\": \"week\", \"week\": \"now\", \"author\": \"somebody\"}"), 201,
				answer);
		answers(post("/requests", "{\"id\": \"q-2\", \"kind\": \"week\", \"week\": \"next\"}"), 200, answer);
		assertThat(read(owner().get().uri("/api/planning").exchange().expectStatus().isOk()).at("/running/week/id")
			.asString()).isEqualTo("q-1");
		assertThat(WORLD.requestRecords).singleElement()
			.satisfies(request -> assertThat(request.author()).isEqualTo(World.OWNER));
	}

	@Test
	void aRequestThatCannotBeSaysWhy() {
		String day = "{\"id\": \"q-1\", \"kind\": \"day\"}";
		answers(post("/requests", day), 409, "{\"code\": \"noAim\", \"hidden\": false}");
		WORLD.hidden = true;
		answers(post("/requests", day), 409, "{\"code\": \"noAim\", \"hidden\": true}");
		answers(post("/requests", "{\"id\": \"q-1\", \"kind\": \"week\"}"), 422, "{\"code\": \"week\"}");
	}

	@ParameterizedTest
	@ValueSource(strings = { "GET ", "POST /requests","GET /rules", "POST /rules", "POST /rules/r/versions", "DELETE /rules/r?versionId=r-2",
			"PUT /rules/order", "POST /check", "POST /plans/p/versions" })
	void everyAddressIsForTheSignedInOwnerWithAProfile(String call) {
		HttpMethod method = HttpMethod.valueOf(call.split(" ")[0]);
		String path = call.split(" ", 2)[1];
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
		WebTestClient.RequestBodySpec request = client.method(method).uri("/api/planning" + path);
		return (List.of(HttpMethod.POST, HttpMethod.PUT).contains(method)
				? request.contentType(MediaType.APPLICATION_JSON).bodyValue("{}") : request)
			.exchange()
			.expectStatus();
	}

}
