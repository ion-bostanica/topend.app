package app.topend.api.planning.adapter.out.ai;

import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.domain.PlanRecords;
import io.micrometer.observation.ObservationRegistry;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * Writes plans on the Claude model that also reads meals. The client reads its time limit and repeats
 * only when it is built, so this one is its own: a minute, and no repeat (R167).
 */
@Component
@ConditionalOnProperty(name = "spring.ai.default", havingValue = "anthropic")
public class AnthropicPlanAdapter implements PlanAi {

	private final PlanAgent agent;

	private final String model;

	public AnthropicPlanAdapter(@Value("${spring.ai.anthropic.base-url:#{null}}") String baseUrl,
			@Value("${spring.ai.anthropic.api-key}") String apiKey,
			@Value("${spring.ai.anthropic.chat.model}") String model,
			@Value("${spring.ai.anthropic.chat.max-tokens}") int maxTokens,
			ObjectProvider<ObservationRegistry> observations) {
		this.model = model;
		this.agent = new PlanAgent(AnthropicChatModel.builder()
			.options(AnthropicChatOptions.builder()
				.baseUrl(baseUrl)
				.apiKey(apiKey)
				.model(model)
				.maxTokens(maxTokens)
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
