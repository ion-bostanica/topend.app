package app.topend.api.nutrition.adapter.out.ai;

import java.util.List;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import org.junit.jupiter.api.Test;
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

import static org.assertj.core.api.Assertions.assertThat;

/** A typed meal runs the same agent on both providers and reports the model and summed tokens (R15, R17, R24). */
class ExtractionAgentTextTest {

	static final String MEAL_JSON = """
			{"items":[{"name":"boiled egg","fdcId":null,"quantity":100,"unit":"g","liquid":false,"confidence":0.7}],
			 "confidence":0.6}""";

	private final FdcClient fdcClient = Mockito.mock(FdcClient.class);

	private static void answers(ChatModel model, String modelName) {
		BDDMockito.given(model.call(BDDMockito.any(Prompt.class)))
			.willReturn(new ChatResponse(List.of(new Generation(new AssistantMessage(MEAL_JSON))),
					ChatResponseMetadata.builder().model(modelName).usage(new DefaultUsage(9000, 1200)).build()));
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
		answers(model, "gpt-5-mini");

		VisionExtractionPort.Extraction extraction = new OpenAiExtractionAdapter(model, fdcClient)
			.extractFromText("a bowl of porridge")
			.block();

		assertThat(extraction.model()).isEqualTo("gpt-5-mini");
		assertThat(extraction.tokens()).isEqualTo(10200);
		assertThat(extraction.proposal().items()).hasSize(1);
		assertThat(userMessage(model).getText()).contains("a bowl of porridge");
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
