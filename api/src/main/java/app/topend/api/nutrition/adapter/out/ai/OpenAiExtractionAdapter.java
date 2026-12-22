package app.topend.api.nutrition.adapter.out.ai;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** OpenAI caches long shared prompt prefixes on its own; no request options needed. */
@Component
@ConditionalOnProperty(name = "spring.ai.default", havingValue = "openai")
public class OpenAiExtractionAdapter implements VisionExtractionPort {

	private final ExtractionAgent agent;

	public OpenAiExtractionAdapter(OpenAiChatModel chatModel, FdcClient fdcClient) {
		this.agent = new ExtractionAgent(ChatClient.builder(chatModel).build(), () -> null, fdcClient);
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
		return "openai";
	}

}
