package app.topend.api.nutrition.adapter.out.ai;

import java.util.function.Supplier;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.adapter.out.fdc.FoodSearchTool;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.util.MimeTypeUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/** The extraction loop both provider adapters share; only the chat model and its options differ. */
final class ExtractionAgent {

	static final String USER_TEXT = "The meal photo.";

	private final ChatClient chatClient;

	private final Supplier<ChatOptions.Builder<?>> options;

	private final FdcClient fdcClient;

	ExtractionAgent(ChatClient chatClient, Supplier<ChatOptions.Builder<?>> options, FdcClient fdcClient) {
		this.chatClient = chatClient;
		this.options = options;
		this.fdcClient = fdcClient;
	}

	Mono<ConsumptionProposal> extract(byte[] image, String mimeType) {
		// Spring AI runs the agentic loop internally: model -> tool_use -> execute -> feed back -> repeat until end_turn.
		// useProviderStructuredOutput() sends our record's JSON schema natively (Anthropic output_format / OpenAI json_schema).
		return Mono.fromCallable(() -> {
			FoodSearchTool tool = new FoodSearchTool(fdcClient);
			ChatClient.ChatClientRequestSpec request = chatClient.prompt()
				.system(VisionExtractionPort.EXTRACTION_PROMPT)
				.user(u -> u.text(USER_TEXT).media(MimeTypeUtils.parseMimeType(mimeType), new ByteArrayResource(image)))
				.tools(tool);
			ChatOptions.Builder<?> requestOptions = options.get();
			if (requestOptions != null) {
				request = request.options(requestOptions);
			}
			ExtractedMeal meal = request.call()
				.entity(ExtractedMeal.class, params -> params.useProviderStructuredOutput());
			return meal == null ? null : ProposalAssembler.assemble(meal, tool);
		}).subscribeOn(Schedulers.boundedElastic());
	}

}
