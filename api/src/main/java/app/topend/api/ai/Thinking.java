package app.topend.api.ai;

import java.util.List;

import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;

/** The provider's thinking arrives as answers of its own, ahead of the one that counts (docs/solutions/thinking-block-read-as-the-answer.md). */
final class Thinking {

	private Thinking() {
	}

	static ChatResponse removedFrom(ChatResponse round) {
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

}
