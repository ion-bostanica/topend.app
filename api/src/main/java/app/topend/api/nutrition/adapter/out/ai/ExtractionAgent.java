package app.topend.api.nutrition.adapter.out.ai;

import java.util.List;
import java.util.function.Consumer;
import java.util.function.Supplier;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.adapter.out.fdc.FoodSearchTool;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.ResponseEntity;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.util.MimeTypeUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * The extraction loop both provider adapters share; only the chat model and its options
 * differ. A photo and a typed meal run the same prompt, tool and schema (R15, R24).
 */
final class ExtractionAgent {

	static final String USER_TEXT = "The meal photo.";

	static final String TYPED_PREFIX = "The meal, in the owner's words: ";

	private final ChatClient chatClient;

	private final Supplier<ChatOptions.Builder<?>> options;

	private final FdcClient fdcClient;

	ExtractionAgent(ChatClient chatClient, Supplier<ChatOptions.Builder<?>> options, FdcClient fdcClient) {
		this.chatClient = chatClient;
		this.options = options;
		this.fdcClient = fdcClient;
	}

	Mono<VisionExtractionPort.Extraction> extract(byte[] image, String mimeType) {
		return run(u -> u.text(USER_TEXT).media(MimeTypeUtils.parseMimeType(mimeType), new ByteArrayResource(image)));
	}

	Mono<VisionExtractionPort.Extraction> extractFromText(String text) {
		return run(u -> u.text(TYPED_PREFIX + text));
	}

	private Mono<VisionExtractionPort.Extraction> run(Consumer<ChatClient.PromptUserSpec> user) {
		// Spring AI runs the agentic loop internally: model -> tool_use -> execute -> feed back -> repeat until end_turn.
		// useProviderStructuredOutput() sends our record's JSON schema natively (Anthropic output_format / OpenAI json_schema).
		return Mono.fromCallable(() -> {
			FoodSearchTool tool = new FoodSearchTool(fdcClient);
			ChatClient.ChatClientRequestSpec request = chatClient.prompt()
				.system(VisionExtractionPort.EXTRACTION_PROMPT)
				.user(user)
				.tools(tool);
			ChatOptions.Builder<?> requestOptions = options.get();
			if (requestOptions != null) {
				request = request.options(requestOptions);
			}
			ResponseEntity<ChatResponse, ExtractedMeal> response = request.call()
				.responseEntity(ExtractedMeal.class, params -> params.useProviderStructuredOutput());
			ExtractedMeal meal = response.entity();
			ConsumptionProposal proposal = meal == null ? new ConsumptionProposal(List.of(), 0)
					: ProposalAssembler.assemble(meal, tool);
			ChatResponseMetadata metadata = response.response() == null ? null : response.response().getMetadata();
			return new VisionExtractionPort.Extraction(proposal, metadata == null ? null : metadata.getModel(),
					tokens(metadata));
		}).subscribeOn(Schedulers.boundedElastic());
	}

	/** The chat models sum usage over every round of the tool loop into the final response. */
	private static long tokens(ChatResponseMetadata metadata) {
		Usage usage = metadata == null ? null : metadata.getUsage();
		if (usage == null) {
			return 0;
		}
		Integer total = usage.getTotalTokens();
		return total == null ? 0 : total;
	}

}
