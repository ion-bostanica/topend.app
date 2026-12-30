package app.topend.api.goals;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.ZoneId;

import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.MarkState;
import app.topend.api.goals.adapter.in.web.GoalsController;
import app.topend.api.goals.adapter.in.web.HabitsController;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.application.StandingsService;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.web.reactive.server.StatusAssertions;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Every address that reads, with the real use case behind it. The answers are those of
 * {@code web/tests/fixtures/goals.json}, which the tests of the app answer from; every value is invented.
 */
@WebFluxTest({ GoalsController.class, HabitsController.class })
@Import({ SecurityConfig.class, ApiPathPrefix.class, StandingsControllerTest.Beans.class })
class StandingsControllerTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	/** The one the tests' settings let in. */
	static final String OWNER_SUB = "100000000000000000001";

	static final Path FIXTURE = Path.of("../web/tests/fixtures/goals.json");

	static final JsonMapper JSON = JsonMapper.shared();

	static final World WORLD = new World();

	@TestConfiguration
	static class Beans {

		@Bean
		GoalsService goalsService() {
			return WORLD.goals;
		}

		@Bean
		HabitsService habitsService() {
			return WORLD.habits;
		}

		@Bean
		StandingsService standingsService() {
			return WORLD.standings;
		}

	}

	@Autowired
	WebTestClient client;

	@BeforeAll
	static void fill() {
		int[] kilos = { 840, 838, 839, 834, 832, 833, 827, 824, 825, 819, 816, 813, 814, 808, 806, 807, 801, 799 };
		for (int i = 0; i < kilos.length; i++) {
			WORLD.kg.put(TODAY.minusDays(3L * (kilos.length - 1 - i)), kilos[i] / 10.0);
		}
		int[] protein = { 128, 131, 118, 126, 0, 133, 124 };
		int[] sleep = { 448, 431, 462, 440, 425, 455, 470 };
		World.days(LocalDate.of(2026, 11, 9), TODAY).forEach(day -> {
			int i = (int) day.toEpochDay() % 7;
			if (protein[i] > 0) {
				WORLD.eat(day, 2300 + protein[i], protein[i]);
			}
			WORLD.save(day, sleep[i], day.isBefore(TODAY));
			if (day.getDayOfWeek() == DayOfWeek.TUESDAY || day.getDayOfWeek() == DayOfWeek.SATURDAY) {
				WORLD.train("a-" + day, day, "yoga", 45);
			}
			if (day.getDayOfWeek() == DayOfWeek.THURSDAY) {
				WORLD.train("r-" + day, day, "running", 40);
			}
			if (day.isBefore(TODAY.minusDays(1))) {
				WORLD.marks.put(day, day.getDayOfWeek() == DayOfWeek.SUNDAY ? MarkState.skipped : MarkState.done);
			}
		});
		WORLD.creatine(KnownPlan.State.running, null);
		makeAndChange();
		WORLD.on(TODAY);
	}

	private static void makeAndChange() {
		WORLD.on(LocalDate.of(2026, 11, 9));
		WORLD.goal("weight", "weight", 84, 79, LocalDate.of(2027, 1, 31));
		WORLD.goal("bench", new GoalDraft("typed", null, null, null, "kg", "Bench press", "reach", 80.0, 95.0,
				LocalDate.of(2027, 2, 28), null));
		WORLD.goal("walk", new GoalDraft("training", "running", "km", null, null, "Run 8 km a week", "reach", 2.0, 8.0,
				LocalDate.of(2027, 1, 31), null));
		WORLD.goals.number("bench", number("n-1", LocalDate.of(2026, 11, 9), 80), World.OWNER).block();
		WORLD.habit("protein", "protein", 120, 5);
		WORLD.yoga("yoga", "yoga", "sessions", 3);
		WORLD.on(LocalDate.of(2026, 11, 23));
		WORLD.goals
			.change("weight", "weight-2", new GoalDraft(null, null, null, null, null, null, null, 82.9, 78.0,
					LocalDate.of(2027, 1, 31), null), World.OWNER)
			.block();
		WORLD.goal("sleep", new GoalDraft("sleep", null, null, null, null, null, "keep", 445.0, 450.0,
				LocalDate.of(2027, 3, 31), 20.0));
		WORLD.habit("creatine", "plan", 1, 6);
		WORLD.habit("phone", new HabitDraft("tick", null, null, null, "Phone out of the bedroom", null, null, null, null,
				6.0));
		WORLD.habit("screen", new HabitDraft("tick", null, null, null, "No screen after 22:00", null, null, null, null,
				5.0));
		WORLD.on(LocalDate.of(2026, 12, 12));
		WORLD.goals.end("walk", "walk-2", "finished", World.OWNER).block();
		WORLD.habits.end("screen", "screen-2", "stopped", World.OWNER).block();
		WORLD.on(TODAY.minusDays(1));
		World.days(LocalDate.of(2026, 11, 23), TODAY.minusDays(1))
			.filter(day -> day.getDayOfWeek() != DayOfWeek.FRIDAY)
			.forEach(day -> tick("t-" + day, day));
		WORLD.goals.number("bench", number("n-2", LocalDate.of(2026, 12, 8), 85), World.OWNER).block();
		WORLD.habits
			.change("protein", "protein-2", new HabitDraft(null, null, null, null, null, LocalDate.of(2027, 1, 4), "days",
					"least", 130.0, 5.0), World.OWNER)
			.block();
		WORLD.session("yoga", "s-1", LocalDate.of(2026, 12, 29), 45);
		WORLD.on(TODAY);
		tick("t-" + TODAY, TODAY);
	}

	private static EntryDraft number(String id, LocalDate date, double value) {
		return new EntryDraft(id, null, null, date, value, null, null, null, 0L);
	}

	private static void tick(String id, LocalDate date) {
		WORLD.habits.tick("phone", new EntryDraft(id, null, null, date, null, null, null, null, 0L), World.OWNER).block();
	}

	private StatusAssertions get(String path) {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.get()
			.uri("/api" + path)
			.exchange()
			.expectStatus();
	}

	private JsonNode answer(String path) {
		return JSON.readTree(get(path).isOk().expectBody().returnResult().getResponseBody());
	}

	@Test
	void theAnswersAreTheOnesTheAppIsTestedWith() throws Exception {
		ObjectNode answers = JSON.createObjectNode();
		answers.set("goals", answer("/goals"));
		answers.set("goalWeight", answer("/goals/weight"));
		answers.set("goalSleep", answer("/goals/sleep"));
		answers.set("goalBench", answer("/goals/bench"));
		answers.set("habitProtein", answer("/habits/protein"));
		answers.set("habitYoga", answer("/habits/yoga"));
		answers.set("habitPhone", answer("/habits/phone"));
		answers.set("today", answer("/habits/today"));
		answers.set("nowWeight", answer("/goals/now?measure=weight"));
		answers.set("nowTraining", answer("/goals/now?measure=training&kind=any&how=minutes"));
		answers.set("nowTyped", answer("/goals/now?measure=typed"));
		answers.set("choices", answer("/goals/choices"));
		WORLD.whyStopped = SyncUseCase.WhyStopped.keyRefused;
		answers.set("goalStopped", answer("/goals/sleep").get("goal"));
		answers.set("habitStopped", answer("/habits/yoga").get("habit"));
		WORLD.whyStopped = null;
		assertThat(answers).isEqualTo(JSON.readTree(Files.readString(FIXTURE)));
	}

	@Test
	void aGoalOrHabitThatIsNotThereAnswers404AndARefusedMeasure422() {
		get("/goals/nope").isNotFound().expectBody().json("{\"code\": \"gone\"}");
		get("/habits/nope").isNotFound().expectBody().json("{\"code\": \"gone\"}");
		get("/goals/now?measure=tick").isEqualTo(422).expectBody().json("{\"code\": \"measure\"}");
		get("/goals/now?measure=training&kind=any").isEqualTo(422).expectBody().json("{\"code\": \"how\"}");
	}

	@ParameterizedTest
	@ValueSource(strings = { "/goals", "/goals/weight", "/goals/now?measure=weight", "/goals/choices",
			"/habits/protein", "/habits/today" })
	void everyAddressIsForTheSignedInOwnerWithAProfile(String path) {
		this.client.get().uri("/api" + path).exchange().expectStatus().isUnauthorized();
		ZoneId zone = WORLD.zone;
		WORLD.zone = null;
		try {
			get(path).isEqualTo(409).expectBody().json("{\"code\": \"noZone\"}");
		}
		finally {
			WORLD.zone = zone;
		}
	}

}
