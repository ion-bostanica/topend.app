package app.topend.api.nutrition.adapter.out.ai;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.function.Supplier;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.adapter.out.fdc.FoodSearchTool;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.ChatClientRequest;
import org.springframework.ai.chat.client.ChatClientResponse;
import org.springframework.ai.chat.client.ResponseEntity;
import org.springframework.ai.chat.client.advisor.api.CallAdvisor;
import org.springframework.ai.chat.client.advisor.api.CallAdvisorChain;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.Ordered;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.util.MimeTypeUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * The extraction loop both provider adapters share; only the chat model and its options
 * differ. A photo and a typed meal run the same prompt, tool and schema (R15, R24). Each run
 * logs one line of numbers, never the meal, its foods or the photo.
 */
final class ExtractionAgent {

	private static final Logger log = LoggerFactory.getLogger(ExtractionAgent.class);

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
			RoundMeter rounds = new RoundMeter();
			long start = System.nanoTime();
			try {
				ChatClient.ChatClientRequestSpec request = chatClient.prompt()
					.system(VisionExtractionPort.EXTRACTION_PROMPT)
					.user(user)
					.tools(tool)
					.advisors(rounds);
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
						rounds.tokens());
			}
			finally {
				log.info("Extraction: rounds {}, searches {} in {} ms, total {} ms {} tokens", rounds.rounds,
						tool.searches(), tool.searchTime().toMillis(), millisSince(start), rounds.tokens());
			}
		}).subscribeOn(Schedulers.boundedElastic());
	}

	private static long millisSince(long start) {
		return Duration.ofNanos(System.nanoTime() - start).toMillis();
	}

	/** The provider's thinking arrives as answers of its own, ahead of the one that counts (docs/solutions/thinking-block-read-as-the-answer.md). */
	static ChatResponse withoutThinking(ChatResponse round) {
		if (round == null) {
			return null;
		}
		List<Generation> answers = round.getResults().stream().filter(answer -> !isThinking(answer)).toList();
		return answers.isEmpty() || answers.size() == round.getResults().size() ? round
				: new ChatResponse(answers, round.getMetadata());
	}

	private static boolean isThinking(Generation answer) {
		AssistantMessage message = answer.getOutput();
		return !message.hasToolCalls()
				&& (message.getMetadata().containsKey("signature") || message.getMetadata().containsKey("data"));
	}

	/**
	 * Times every model round and adds up the usage. The tool loop's advisor returns only the last
	 * round's usage, so this one sits inside the loop, next to the model. For the same reason it is
	 * the place that drops the thinking from each round.
	 */
	private static final class RoundMeter implements CallAdvisor {

		private final List<Round> rounds = new CopyOnWriteArrayList<>();

		@Override
		public ChatClientResponse adviseCall(ChatClientRequest request, CallAdvisorChain chain) {
			long start = System.nanoTime();
			long tokens = 0;
			try {
				ChatClientResponse response = chain.nextCall(request);
				tokens = tokensOf(response.chatResponse());
				return response.mutate().chatResponse(withoutThinking(response.chatResponse())).build();
			}
			finally {
				this.rounds.add(new Round(millisSince(start), tokens));
			}
		}

		private static long tokensOf(ChatResponse round) {
			Usage usage = round == null ? null : round.getMetadata().getUsage();
			Integer tokens = usage == null ? null : usage.getTotalTokens();
			return tokens == null ? 0 : tokens;
		}

		long tokens() {
			return this.rounds.stream().mapToLong(Round::tokens).sum();
		}

		@Override
		public String getName() {
			return "Round meter";
		}

		@Override
		public int getOrder() {
			return Ordered.LOWEST_PRECEDENCE - 1;
		}

	}

	private record Round(long millis, long tokens) {

		@Override
		public String toString() {
			return this.millis + " ms " + this.tokens + " tokens";
		}

	}

}
