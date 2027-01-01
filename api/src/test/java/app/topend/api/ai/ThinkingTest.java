package app.topend.api.ai;

import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;

import static org.assertj.core.api.Assertions.assertThat;

class ThinkingTest {

	private static final Generation THINKING = new Generation(
			AssistantMessage.builder().content("").properties(Map.of("signature", "s-1")).build());

	@Test
	void anAnswerOfThinkingAloneStaysAsItWas() {
		ChatResponse only = new ChatResponse(List.of(THINKING));

		assertThat(Thinking.removedFrom(only)).isSameAs(only);
	}

	@Test
	void theAnswerBesideTheThinkingStays() {
		Generation answer = new Generation(new AssistantMessage("an answer"));

		assertThat(Thinking.removedFrom(new ChatResponse(List.of(THINKING, answer))).getResults())
			.containsExactly(answer);
	}

}
