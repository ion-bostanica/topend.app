package app.topend.api.planning;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import app.topend.api.planning.adapter.out.ai.ShippedPlanAi;
import app.topend.api.planning.application.port.in.PlanAsk;
import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.Trained;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIf;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Writes one plan for the next week on the real provider, from invented records. Opt-in: it runs only
 * when the key of the provider is exported, OPENAI_API_KEY or ANTHROPIC_API_KEY. SPRING_AI_DEFAULT
 * chooses when both are.
 */
@EnabledIf("aKeyIsSet")
class PlanWriterIT {

	private static final Logger log = LoggerFactory.getLogger(PlanWriterIT.class);

	private static boolean has(String key) {
		String value = System.getenv(key);
		return value != null && !value.isBlank();
	}

	private static String provider() {
		String chosen = System.getenv("SPRING_AI_DEFAULT");
		return chosen != null && !chosen.isBlank() ? chosen : has("ANTHROPIC_API_KEY") ? "anthropic" : "openai";
	}

	static boolean aKeyIsSet() {
		return has(provider().equals("openai") ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY");
	}

	@Test
	void aWeekIsWrittenThatKeepsTheRules() {
		ShippedPlanAi.with(provider(), PlanWriterIT::writes);
	}

	private static void writes(PlanAi ai) {
		World world = new World();
		world.now = World.at(World.THU, "12:00");
		world.named.add(new Named(new Aim(Aim.Kind.goal, "goal-1"), true, "Run 10 km in 50 minutes", "typed", null, null,
				"min", null, null, null, null));
		world.watched(World.WED, true, new Trained(World.WED.atTime(18, 12), "running", 2520L, 7100.0, 438, 141, 167,
				88.0, 3.1, 0.4));
		world.rule("hard", World.NO_TWO_HARD);
		world.rule("nights", World.NO_NIGHTS);
		world.start(ai);

		world.writer.ask(new PlanAsk("r", "week", "next"), World.OWNER).block();
		PlanRequest ended = waitForTheEnd(world);

		log.info("Plan by {}: {} in {} s, {} tokens, {} answers", ended.made().model(), ended.end(),
				ended.made().seconds(), ended.made().tokens(), ended.made().answers());
		assertThat(ended.end()).isEqualTo(End.written);
		assertThat(ended.made().tokens()).isPositive();
		assertThat(world.planRecords).singleElement().satisfies(plan -> {
			assertThat(plan.days().dates()).hasSize(7);
			assertThat(plan.days().sessions().values().stream().flatMap(List::stream)).isNotEmpty();
		});
	}

	private static PlanRequest waitForTheEnd(World world) {
		Instant start = Instant.now();
		Instant asked = world.now;
		while (Duration.between(start, Instant.now()).compareTo(PlanRequest.LONGEST) < 0) {
			world.now = asked.plus(Duration.between(start, Instant.now()));
			PlanRequest request = world.requests.all().block().getFirst();
			if (!request.running()) {
				return request;
			}
			try {
				Thread.sleep(500);
			}
			catch (InterruptedException stopped) {
				Thread.currentThread().interrupt();
				throw new IllegalStateException(stopped);
			}
		}
		throw new AssertionError("no end after " + PlanRequest.LONGEST);
	}

}
