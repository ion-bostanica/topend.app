package app.topend.api.nutrition.adapter.out.ai;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import org.springframework.ai.anthropic.AnthropicChatModel;
import org.springframework.ai.anthropic.AnthropicChatOptions;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.metadata.ChatResponseMetadata;
import org.springframework.ai.chat.metadata.DefaultUsage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.core.io.FileSystemResource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A typed meal runs the same agent on both providers and reports the model and summed tokens (R15, R17, R24). */
@ExtendWith(OutputCaptureExtension.class)
class ExtractionAgentTextTest {

	static final String MEAL_JSON = """
			{"items":[{"name":"boiled egg","fdcId":null,"quantity":100,"unit":"g","confidence":0.7}],
			 "confidence":0.6}""";

	static final String SEARCH_JSON = """
			{"queries":["boiled egg"]}""";

	private final FdcClient fdcClient = Mockito.mock(FdcClient.class);

	private static void answers(ChatModel model, String modelName) {
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class)))
			.willReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(MEAL_JSON))),
					ChatResponseMetadata.builder().model(modelName).usage(new DefaultUsage(9000, 1200)).build()));
	}

	private static void searchesThenAnswers(ChatModel model) {
		AssistantMessage search = AssistantMessage.builder()
			.toolCalls(List.of(new AssistantMessage.ToolCall("c-1", "function", "searchFoods", SEARCH_JSON)))
			.build();
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class)))
			.willReturn(round(search, new DefaultUsage(8000, 500)))
			.willReturn(round(new AssistantMessage(MEAL_JSON), new DefaultUsage(9000, 700)));
	}

	private static ChatResponse round(AssistantMessage message, DefaultUsage usage) {
		return new ChatResponse(List.of(new Generation(message)),
				ChatResponseMetadata.builder().model("a-model").usage(usage).build());
	}

	private static UserMessage userMessage(ChatModel model) {
		ArgumentCaptor<Prompt> prompt = ArgumentCaptor.forClass(Prompt.class);
		Mockito.verify(model).call(prompt.capture());
		return prompt.getValue().getUserMessage();
	}

	@Test
	void anthropicTurnsTypedWordsIntoAProposal() {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		answers(model, "claude-haiku-4-5");

		VisionExtractionPort.Extraction extraction = new AnthropicExtractionAdapter(model, fdcClient)
			.extractFromText("two boiled eggs")
			.block();

		assertThat(extraction.model()).isEqualTo("claude-haiku-4-5");
		assertThat(extraction.tokens()).isEqualTo(10200);
		assertThat(extraction.proposal().items()).singleElement().satisfies(item -> {
			assertThat(item.name()).isEqualTo("boiled egg");
			assertThat(item.fdcId()).isNull();
			assertThat(item.quantity()).isEqualTo(100);
		});
		UserMessage user = userMessage(model);
		assertThat(user.getText()).contains("two boiled eggs");
		assertThat(user.getMedia()).isEmpty();
	}

	@Test
	void openAiTurnsTypedWordsIntoAProposal() {
		OpenAiChatModel model = Mockito.mock(OpenAiChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(OpenAiChatOptions.builder().build());
		answers(model, "gpt-6-luna");

		VisionExtractionPort.Extraction extraction = new OpenAiExtractionAdapter(model, fdcClient)
			.extractFromText("a bowl of porridge")
			.block();

		assertThat(extraction.model()).isEqualTo("gpt-6-luna");
		assertThat(extraction.tokens()).isEqualTo(10200);
		assertThat(extraction.proposal().items()).hasSize(1);
		assertThat(userMessage(model).getText()).contains("a bowl of porridge");
	}

	@Test
	void anthropicTokensAreSummedOverEveryRoundOfTheToolLoop() {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		searchesThenAnswers(model);

		VisionExtractionPort.Extraction extraction = new AnthropicExtractionAdapter(model, fdcClient)
			.extractFromText("two boiled eggs")
			.block();

		Mockito.verify(model, Mockito.times(2)).call(BDDMockito.any(Prompt.class));
		assertThat(extraction.tokens()).isEqualTo(8500 + 9700);
		assertThat(extraction.proposal().items()).hasSize(1);
	}

	@Test
	void openAiTokensAreSummedOverEveryRoundOfTheToolLoop() {
		OpenAiChatModel model = Mockito.mock(OpenAiChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(OpenAiChatOptions.builder().build());
		searchesThenAnswers(model);

		VisionExtractionPort.Extraction extraction = new OpenAiExtractionAdapter(model, fdcClient)
			.extractFromText("two boiled eggs")
			.block();

		Mockito.verify(model, Mockito.times(2)).call(BDDMockito.any(Prompt.class));
		assertThat(extraction.tokens()).isEqualTo(8500 + 9700);
	}

	private static Generation thinking(String key) {
		return new Generation(AssistantMessage.builder().content("").properties(Map.of(key, "s-1")).build());
	}

	private static AnthropicChatModel sonnet() {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		return model;
	}

	private static ChatResponse round(DefaultUsage usage, Generation... generations) {
		return new ChatResponse(List.of(generations),
				ChatResponseMetadata.builder().model("a-model").usage(usage).build());
	}

	@ParameterizedTest
	@ValueSource(strings = { "signature", "data" })
	void thinkingBeforeTheAnswerIsDropped(String key) {
		AnthropicChatModel model = sonnet();
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class)))
			.willReturn(round(new DefaultUsage(9000, 1200), thinking(key),
					new Generation(new AssistantMessage(MEAL_JSON))));

		VisionExtractionPort.Extraction extraction = new AnthropicExtractionAdapter(model, fdcClient)
			.extractFromText("two boiled eggs")
			.block();

		assertThat(extraction.proposal().items()).singleElement()
			.satisfies(item -> assertThat(item.name()).isEqualTo("boiled egg"));
		assertThat(extraction.model()).isEqualTo("a-model");
		assertThat(extraction.tokens()).isEqualTo(10200);
	}

	@ParameterizedTest
	@ValueSource(strings = { "signature", "data" })
	void thinkingBesideAToolCallKeepsTheSearchAndTheAnswer(String key) {
		AnthropicChatModel model = sonnet();
		AssistantMessage search = AssistantMessage.builder()
			.toolCalls(List.of(new AssistantMessage.ToolCall("c-1", "function", "searchFoods", SEARCH_JSON)))
			.build();
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class)))
			.willReturn(round(new DefaultUsage(8000, 500), thinking(key), new Generation(search)))
			.willReturn(round(new DefaultUsage(9000, 700), thinking(key),
					new Generation(new AssistantMessage(MEAL_JSON))));

		VisionExtractionPort.Extraction extraction = new AnthropicExtractionAdapter(model, fdcClient)
			.extractFromText("two boiled eggs")
			.block();

		Mockito.verify(model, Mockito.times(2)).call(BDDMockito.any(Prompt.class));
		assertThat(extraction.proposal().items()).hasSize(1);
		assertThat(extraction.tokens()).isEqualTo(8500 + 9700);
	}

	@Test
	void theShippedConfigurationReadsMealsWithSonnet() throws IOException {
		assertThat(new YamlPropertySourceLoader().load("shipped", new FileSystemResource("src/main/resources/application.yaml")))
			.singleElement()
			.satisfies(shipped -> assertThat(shipped.getProperty("spring.ai.anthropic.chat.model"))
				.hasToString("claude-sonnet-5-6"));
	}

	@Test
	void oneLineOfNumbersPerExtractionNeverTheMeal(CapturedOutput output) {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		searchesThenAnswers(model);

		new AnthropicExtractionAdapter(model, fdcClient).extractFromText("two boiled eggs").block();

		assertThat(output.getAll().lines().filter(line -> line.contains("Extraction:"))).singleElement()
			.asString()
			.containsPattern("Extraction: rounds \\[\\d+ ms 8500 tokens, \\d+ ms 9700 tokens\\], "
					+ "searches 1 in \\d+ ms, total \\d+ ms 18200 tokens$")
			.doesNotContain("egg");
		assertThat(output.getAll()).doesNotContain("boiled");
	}

	@Test
	void openAiLogsTheSameNumbers(CapturedOutput output) {
		OpenAiChatModel model = Mockito.mock(OpenAiChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(OpenAiChatOptions.builder().build());
		searchesThenAnswers(model);

		new OpenAiExtractionAdapter(model, fdcClient).extractFromText("two boiled eggs").block();

		assertThat(output.getAll().lines().filter(line -> line.contains("Extraction:"))).singleElement()
			.asString()
			.containsPattern("Extraction: rounds \\[\\d+ ms 8500 tokens, \\d+ ms 9700 tokens\\], "
					+ "searches 1 in \\d+ ms, total \\d+ ms 18200 tokens$");
	}

	@Test
	void aFailedExtractionLogsItsNumbersToo(CapturedOutput output) {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class))).willThrow(new IllegalStateException("no eggs"));

		assertThatThrownBy(() -> new AnthropicExtractionAdapter(model, fdcClient).extractFromText("eggs").block())
			.isInstanceOf(IllegalStateException.class);

		assertThat(output.getAll().lines().filter(line -> line.contains("Extraction:"))).singleElement()
			.asString()
			.containsPattern("Extraction: rounds \\[\\d+ ms 0 tokens\\], searches 0 in 0 ms, total \\d+ ms 0 tokens$");
	}

	@Test
	void aPhotoStillGoesAsMediaBesideTheSameSystemPrompt() {
		AnthropicChatModel model = Mockito.mock(AnthropicChatModel.class);
		BDDMockito.given(model.getOptions()).willReturn(AnthropicChatOptions.builder().build());
		answers(model, "claude-haiku-4-5");

		new AnthropicExtractionAdapter(model, fdcClient).extract(new byte[] { 1, 2, 3 }, "image/jpeg").block();

		ArgumentCaptor<Prompt> prompt = ArgumentCaptor.forClass(Prompt.class);
		Mockito.verify(model).call(prompt.capture());
		assertThat(prompt.getValue().getUserMessage().getMedia()).hasSize(1);
		assertThat(prompt.getValue().getSystemMessage().getText()).isEqualTo(VisionExtractionPort.EXTRACTION_PROMPT);
	}

}
