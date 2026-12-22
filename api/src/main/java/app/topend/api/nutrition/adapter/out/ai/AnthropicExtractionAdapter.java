package app.topend.api.nutrition.adapter.out.ai;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import org.springframework.ai.anthropic.AnthropicCacheOptions;
import org.springframework.ai.anthropic.AnthropicCacheStrategy;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Anthropic caches the system prompt and tool definitions across the loop's rounds. */
@Component
@ConditionalOnProperty(name = "spring.ai.default", havingValue = "anthropic")
public class AnthropicExtractionAdapter implements VisionExtractionPort {

	private final ExtractionAgent agent;

	public AnthropicExtractionAdapter(AnthropicChatModel chatModel, FdcClient fdcClient) {
		this.agent = new ExtractionAgent(ChatClient.builder(chatModel).build(), () -> AnthropicChatOptions.builder()
			.cacheOptions(AnthropicCacheOptions.builder().strategy(AnthropicCacheStrategy.SYSTEM_AND_TOOLS).build()), fdcClient);
	}

	@Override
	public Mono<Extraction> extract(byte[] image, String mimeType) {
		return agent.extract(image, mimeType);
	}

	@Override
	public Mono<Extraction> extractFromText(String text) {
		return agent.extractFromText(text);
	}

	@Override
	public String provider() {
		return "anthropic";
	}

}
