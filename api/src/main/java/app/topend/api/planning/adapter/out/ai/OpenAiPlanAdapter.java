package app.topend.api.planning.adapter.out.ai;

import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.domain.PlanRecords;
import io.micrometer.observation.ObservationRegistry;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * Writes plans on a model of their own, which takes no temperature, and asks OpenAI not to save the
 * answer (ADR 0027). The client is its own too: a minute, and no repeat (R167).
 */
@Component
@ConditionalOnProperty(name = "spring.ai.default", havingValue = "openai")
public class OpenAiPlanAdapter implements PlanAi {

	private final PlanAgent agent;

	private final String model;

	public OpenAiPlanAdapter(@Value("${spring.ai.openai.base-url:#{null}}") String baseUrl,
			@Value("${spring.ai.openai.api-key}") String apiKey, @Value("${topend.plans.openai-model}") String model,
			@Value("${spring.ai.openai.chat.max-completion-tokens}") int maxTokens,
			ObjectProvider<ObservationRegistry> observations) {
		this.model = model;
		this.agent = new PlanAgent(OpenAiChatModel.builder()
			.options(OpenAiChatOptions.builder()
				.baseUrl(baseUrl)
				.apiKey(apiKey)
				.model(model)
				.maxCompletionTokens(maxTokens)
				.store(false)
				.timeout(LONGEST)
				.maxRetries(0)
				.build())
			.observationRegistry(observations.getIfUnique(() -> ObservationRegistry.NOOP))
			.build());
	}

	@Override
	public Mono<Reply> write(PlanRecords records, String task) {
		return this.agent.write(records, task);
	}

	@Override
	public String model() {
		return this.model;
	}

}
