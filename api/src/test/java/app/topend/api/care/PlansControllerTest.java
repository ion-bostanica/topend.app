package app.topend.api.care;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.InstantSource;
import java.time.ZoneId;
import java.time.ZoneOffset;

import app.topend.api.care.adapter.in.web.PlansController;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.application.port.out.OwnerZone;
import app.topend.api.care.domain.PlanVersion;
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

import static org.assertj.core.api.Assertions.assertThat;

/** The plan addresses with the real use case behind them; only the store and the profile are replaced. */
@WebFluxTest(PlansController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class, PlansControllerTest.Care.class })
class PlansControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	/** Late on the 22nd in UTC, already the 23rd in the owner's zone. */
	static final Instant NOW = Instant.parse("2026-12-22T23:30:00Z");

	static final Path FIXTURE = Path.of("../web/tests/fixtures/care-plans.json");

	@TestConfiguration
	static class Care {

		Mono<ZoneId> zone;

		Instant now;

		@Bean
		InMemoryPlanStore planStore() {
			return new InMemoryPlanStore();
		}

		@Bean
		PlansService plansService(InMemoryPlanStore store) {
			OwnerZone owner = () -> this.zone;
			InstantSource clock = () -> this.now;
			return new PlansService(store, owner, clock.withZone(ZoneOffset.UTC));
		}

	}

	@Autowired
	WebTestClient client;

	@Autowired
	InMemoryPlanStore store;

	@Autowired
	Care care;

	@BeforeEach
	void empty() {
		this.store.records.clear();
		this.care.zone = Mono.just(ZoneId.of("Europe/Berlin"));
		this.care.now = NOW;
	}

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	private StatusAssertions post(String path, String body) {
		return owner().post()
			.uri("/api/care/plans" + path)
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(body)
			.exchange()
			.expectStatus();
	}

	private StatusAssertions createLater(String id, String version) {
		this.care.now = this.care.now.plusSeconds(1);
		return create(id, version);
	}

	private StatusAssertions create(String id, String version) {
		return post("", "{\"id\": \"%s\", \"versionId\": \"%s-1\", \"version\": %s}".formatted(id, id, version));
	}

	private StatusAssertions change(String id, String versionId, String version) {
		return post("/" + id + "/versions", "{\"versionId\": \"%s\", \"version\": %s}".formatted(versionId, version));
	}

	private StatusAssertions stop(String id, String versionId, String lastDay) {
		return post("/" + id + "/stop", "{\"versionId\": \"%s\", \"lastDay\": \"%s\"}".formatted(versionId, lastDay));
	}

	private StatusAssertions remove(String id, String versionId) {
		return owner().delete().uri("/api/care/plans/" + id + "?versionId=" + versionId).exchange().expectStatus();
	}

	private WebTestClient.BodyContentSpec plans() {
		return owner().get().uri("/api/care/plans").exchange().expectStatus().isOk().expectBody();
	}

	private static void refused(StatusAssertions status, String code) {
		status.isEqualTo(422).expectBody().json("{\"code\": \"" + code + "\"}", JsonCompareMode.STRICT);
	}

	static String magnesium(String from, int amount) {
		return """
				{"from": "%1$s", "kind": "supplement", "name": "Magnesium", "unit": "mg",
				 "doses": [{"day": "%1$s", "amount": %2$d}], "schedule": "daily", "parts": [{"part": "bedtime"}]}"""
			.formatted(from, amount);
	}

	@Test
	void theAnswerIsTheOneTheAppIsTestedWith() throws Exception {
		createLater("pre", """
				{"from": "2026-12-16", "kind": "medication", "name": "Prednisolone",
				 "purpose": "Course from the doctor", "note": "With breakfast", "unit": "mg",
				 "doses": [{"day": "2026-12-16", "amount": 10}, {"day": "2026-12-28", "amount": 5}],
				 "schedule": "daily", "parts": [{"part": "morning", "time": "07:30"}], "end": "2027-01-05"}""")
			.isCreated();
		createLater("ibu", """
				{"from": "2026-10-24", "kind": "medication", "name": "Ibuprofen", "purpose": "Headache", "unit": "mg",
				 "doses": [{"day": "2026-10-24", "amount": 400}], "schedule": "need"}""").isCreated();
		createLater("vid", """
				{"from": "2026-10-24", "kind": "supplement", "name": "Vitamin D", "note": "With breakfast",
				 "unit": "µg", "doses": [{"day": "2026-10-24", "amount": 50}], "schedule": "daily",
				 "parts": [{"part": "morning"}]}""").isCreated();
		change("vid", "vid-2", """
				{"from": "2026-12-28", "kind": "supplement", "name": "Vitamin D3", "note": "With breakfast",
				 "unit": "µg", "doses": [{"day": "2026-12-28", "amount": 25}], "schedule": "daily",
				 "parts": [{"part": "morning"}]}""").isCreated();
		createLater("b12", """
				{"from": "2026-12-14", "kind": "supplement", "name": "Vitamin B12", "unit": "µg",
				 "doses": [{"day": "2026-12-14", "amount": 500}], "schedule": "every", "every": 3,
				 "parts": [{"part": "midday"}]}""").isCreated();
		change("b12", "b12-2", """
				{"from": "2026-12-23", "kind": "supplement", "name": "Vitamin B12", "unit": "µg",
				 "doses": [{"day": "2026-12-23", "amount": 250}], "schedule": "every", "every": 3,
				 "parts": [{"part": "midday"}]}""").isCreated();
		createLater("fee", """
				{"from": "2026-10-24", "kind": "routine", "name": "Foot care", "schedule": "days",
				 "weekdays": ["WEDNESDAY", "SATURDAY"], "parts": [{"part": "evening"}],
				 "steps": [{"id": "fee0", "text": "Soak"}, {"id": "fee1", "text": "File"},
				           {"id": "fee2", "text": "Cream"}]}""").isCreated();
		createLater("amo", """
				{"from": "2026-12-01", "kind": "medication", "name": "Amoxicillin",
				 "purpose": "Course from the doctor", "unit": "mg", "doses": [{"day": "2026-12-01", "amount": 500}],
				 "schedule": "daily", "parts": [{"part": "morning"}, {"part": "midday"}, {"part": "bedtime"}]}""")
			.isCreated();
		stop("amo", "amo-2", "2026-12-07").isCreated();

		plans().json(Files.readString(FIXTURE), JsonCompareMode.STRICT);
	}

	@Test
	void aRepeatedSaveAnswers200AndSavesNothingNew() {
		create("mag", magnesium("2026-12-23", 300)).isCreated().expectBody()
			.json("{\"id\": \"mag\", \"versionId\": \"mag-1\"}", JsonCompareMode.STRICT);
		create("mag", magnesium("2026-12-23", 300)).isOk();
		change("mag", "mag-2", magnesium("2026-12-24", 200)).isCreated();
		change("mag", "mag-2", magnesium("2026-12-24", 200)).isOk();
		stop("mag", "mag-3", "2026-12-30").isCreated();
		stop("mag", "mag-3", "2026-12-30").isOk();

		assertThat(this.store.records).hasSize(3);
		plans().jsonPath("$.plans.length()").isEqualTo(1).jsonPath("$.plans[0].versions.length()").isEqualTo(2);
	}

	@Test
	void everyRecordCarriesTheOwnerAndAnOrderEvenAtTheSameInstant() {
		create("mag", magnesium("2026-12-23", 300)).isCreated();
		change("mag", "a", magnesium("2026-12-24", 200).replace("{\"from\"", "{\"author\": \"someone\", \"from\""))
			.isCreated();
		remove("mag", "b").isNoContent();

		assertThat(this.store.all().collectList().block()).extracting(PlanVersion::author).containsOnly(OWNER_SUB);
		assertThat(this.store.all().map(PlanVersion::id).collectList().block()).containsExactly("mag-1", "a", "b");
		assertThat(this.store.records.get("mag-1").savedAt()).isEqualTo(NOW);
		assertThat(this.store.records.get("mag-1").savedOn()).isEqualTo("2026-12-23");
	}

	@Test
	void anIdThatIsTakenIsRefused() {
		create("mag", magnesium("2026-12-23", 300)).isCreated();
		create("zin", magnesium("2026-12-23", 10)).isCreated();

		refused(post("", "{\"id\": \"mag\", \"versionId\": \"other\", \"version\": " + magnesium("2026-12-23", 1) + "}"),
				"id");
		refused(change("mag", "zin-1", magnesium("2026-12-23", 1)), "versionId");
		refused(stop("mag", "mag-1", "2026-12-24"), "versionId");
		refused(remove("mag", "mag-1"), "versionId");
		refused(create("no spaces", magnesium("2026-12-23", 1)), "id");
		refused(post("", "{\"id\": \"new\", \"version\": " + magnesium("2026-12-23", 1) + "}"), "versionId");
		assertThat(this.store.records).hasSize(2);
	}

	@Test
	void aRefusedFieldAnswersItsCodeAndSavesNothing() {
		refused(create("mag", magnesium("2026-12-23", 0)), "amount");
		refused(create("mag", magnesium("2026-12-23", 1).replace("Magnesium", "n".repeat(81))), "name");
		refused(create("mag", magnesium("2026-12-23", 1).replace("mg", "spoon")), "unit");
		refused(create("mag", "null"), "version");
		assertThat(this.store.records).isEmpty();

		create("mag", magnesium("2026-12-20", 300)).isCreated();
		refused(change("mag", "mag-2", magnesium("2026-12-19", 200)), "from");
		refused(change("mag", "mag-2", magnesium("2026-12-23", 0)), "amount");
		refused(change("mag", "mag-2", """
				{"from": "2026-12-23", "kind": "routine", "name": "Teeth", "schedule": "need",
				 "steps": [{"id": "s", "text": "Floss"}]}"""), "kind");
		refused(stop("mag", "mag-2", "2026-12-19"), "lastDay");
		refused(stop("mag", "mag-2", ""), "lastDay");
		assertThat(this.store.records).hasSize(1);
	}

	@Test
	void aRemovedPlanIsInNoAnswerAndTakesNoFurtherVersion() {
		create("mag", magnesium("2026-12-20", 300)).isCreated();
		remove("mag", "mag-2").isNoContent();
		remove("mag", "mag-2").isNoContent();
		remove("mag", "mag-3").isNoContent();
		remove("never", "x-1").isNoContent();

		plans().jsonPath("$.plans").isEmpty();
		refused(change("mag", "mag-4", magnesium("2026-12-23", 200)), "gone");
		refused(stop("mag", "mag-4", "2026-12-23"), "gone");
		refused(change("never", "x-2", magnesium("2026-12-23", 200)), "gone");
		refused(stop("never", "x-2", "2026-12-23"), "gone");
		assertThat(this.store.records).containsOnlyKeys("mag-1", "mag-2");
	}

	@Test
	void anErasedPlanIsGone() {
		create("mag", magnesium("2026-12-20", 300)).isCreated();
		this.store.records.clear();

		refused(change("mag", "mag-2", magnesium("2026-12-23", 200)), "gone");
		refused(stop("mag", "mag-2", "2026-12-23"), "gone");
	}

	@Test
	void withoutAProfileEveryAddressAnswersNoZone() {
		this.care.zone = Mono.empty();

		for (StatusAssertions status : new StatusAssertions[] {
				owner().get().uri("/api/care/plans").exchange().expectStatus(),
				create("mag", magnesium("2026-12-23", 300)), change("mag", "v", magnesium("2026-12-23", 300)),
				stop("mag", "v", "2026-12-23"), remove("mag", "v") }) {
			status.isEqualTo(409).expectBody().json("{\"code\": \"noZone\"}", JsonCompareMode.STRICT);
		}
		assertThat(this.store.records).isEmpty();
	}

	@Test
	void signedOutIsRefused() {
		this.client.get().uri("/api/care/plans").exchange().expectStatus().isUnauthorized();
		this.client.mutateWith(SecurityMockServerConfigurers.csrf())
			.delete()
			.uri("/api/care/plans/mag?versionId=v")
			.exchange()
			.expectStatus()
			.isUnauthorized();
	}

}
