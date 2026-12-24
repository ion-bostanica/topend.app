package app.topend.api.nutrition;

import java.time.Duration;
import java.util.Optional;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.springframework.boot.test.context.SpringBootTest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Live agentic-loop test: real vision model + real USDA FDC calls via the searchFoods tool.
 * Photos are human-classified samples from Wikimedia Commons (a red apple; a bibimbap bowl).
 * Opt-in: only runs when FDC_API_KEY is exported; the AI key comes from the active
 * provider's config (switch providers with SPRING_AI_DEFAULT=anthropic|openai). It also runs once a week
 * in GitHub (quality.yml), which reads what it writes to {@link LiveAgentRecord}. The full plate goes first,
 * so the one-food photo is timed on a warm application, as in production (FirstMealWarmUp).
 */
@SpringBootTest
@EnabledIfEnvironmentVariable(named = "FDC_API_KEY", matches = ".+")
class ExtractionAgentIT {

	private static final Logger log = LoggerFactory.getLogger(ExtractionAgentIT.class);

	private static final Duration NO_ANSWER_AFTER = Duration.ofMinutes(3);

	/** The agent's search tool gives up after this time (FoodSearchTool), so a slower answer is none. */
	private static final Duration SEARCH_LIMIT = Duration.ofSeconds(3);

	private final LiveAgentRecord record = LiveAgentRecord.fromEnvironment();

	@Autowired
	VisionExtractionPort extraction;

	@Autowired
	FdcClient foodSearch;

	@Autowired
	MeterRegistry meters;

	@ParameterizedTest
	@CsvSource({ "full-plate, photos/meal.jpg", "one-food, photos/apple.jpg" })
	void extractsFoodsFromKnownPhoto(String kind, String photo) throws Exception {
		byte[] image = new ClassPathResource(photo).getInputStream().readAllBytes();

		double inputBefore = tokens("input");
		double outputBefore = tokens("output");

		long start = System.nanoTime();
		VisionExtractionPort.Extraction answer = extract(kind, image);
		Duration time = Duration.ofNanos(System.nanoTime() - start);
		ConsumptionProposal proposal = answer.proposal();
		long foods = proposal.items().stream().filter(item -> item.fdcId() != null && item.kcal() > 0).count();
		if (foods == 0) {
			requireFoodSearch();
		}
		this.record.answered(kind, foods, time, answer.tokens());

		log.info("Proposal for {}: {}", photo, proposal);
		log.info("Tokens for {}: input={} output={}", photo, (long) (tokens("input") - inputBefore),
				(long) (tokens("output") - outputBefore));
		assertThat(proposal).isNotNull();
		assertThat(proposal.items()).isNotEmpty();
		assertThat(proposal.items()).allSatisfy(item -> assertThat(item.name()).isNotBlank());
		// Foods the tool can't resolve stay fdcId=null with zero nutrients (FR-NUT-2: a human fixes them) —
		// but the photo must yield at least one resolved item with real energy data.
		assertThat(proposal.items()).anySatisfy(item -> {
			assertThat(item.fdcId()).isNotNull();
			assertThat(item.kcal()).isGreaterThan(0);
		});
		assertThat(proposal.confidence()).isBetween(0.0, 1.0);
	}

	private VisionExtractionPort.Extraction extract(String kind, byte[] image) throws Exception {
		try {
			return this.extraction.extract(image, "image/jpeg").timeout(NO_ANSWER_AFTER).block();
		}
		catch (RuntimeException failure) {
			Optional<String> noAnswer = LiveAgentRecord.noAnswer(failure);
			if (noAnswer.isPresent()) {
				notMeasured(noAnswer.get());
			}
			this.record.failed(kind);
			throw failure;
		}
	}

	/** The agent's tool turns a failed search into no candidates, so a photo without a food asks the service itself. */
	private void requireFoodSearch() throws Exception {
		boolean answers;
		long start = System.nanoTime();
		try {
			answers = !this.foodSearch.search("apple").isEmpty()
					&& Duration.ofNanos(System.nanoTime() - start).compareTo(SEARCH_LIMIT) < 0;
		}
		catch (RuntimeException failure) {
			answers = false;
		}
		if (!answers) {
			notMeasured("the food search service did not answer");
		}
	}

	/** In the weekly run the three checks read "not measured"; a run by hand fails, so a wrong key is not a pass. */
	private void notMeasured(String reason) throws Exception {
		if (System.getenv("LIVE_AGENT_RECORD") == null) {
			throw new AssertionError(reason);
		}
		this.record.unmeasured(reason);
		Assumptions.abort(reason);
	}

	private double tokens(String type) {
		return this.meters.find("gen_ai.client.token.usage")
			.tag("gen_ai.token.type", type)
			.counters()
			.stream()
			.mapToDouble(Counter::count)
			.sum();
	}

}
