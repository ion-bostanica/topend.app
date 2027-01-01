package app.topend.api.ai;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

import org.springframework.ai.chat.client.ChatClientRequest;
import org.springframework.ai.chat.client.ChatClientResponse;
import org.springframework.ai.chat.client.advisor.api.CallAdvisor;
import org.springframework.ai.chat.client.advisor.api.CallAdvisorChain;
import org.springframework.ai.chat.metadata.Usage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.core.Ordered;

/**
 * Times every model round and adds up the usage. The tool loop's advisor returns only the last
 * round's usage, so this one sits inside the loop, next to the model. For the same reason it is
 * the place that drops the thinking from each round. One meter serves one request.
 */
public final class RoundMeter implements CallAdvisor {

	private final List<Round> rounds = new CopyOnWriteArrayList<>();

	@Override
	public ChatClientResponse adviseCall(ChatClientRequest request, CallAdvisorChain chain) {
		long start = System.nanoTime();
		long tokens = 0;
		try {
			ChatClientResponse response = chain.nextCall(request);
			tokens = tokensOf(response.chatResponse());
			return response.mutate().chatResponse(Thinking.removedFrom(response.chatResponse())).build();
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

	/** @param start a reading of {@link System#nanoTime()} */
	public static long millisSince(long start) {
		return Duration.ofNanos(System.nanoTime() - start).toMillis();
	}

	public List<Round> rounds() {
		return List.copyOf(this.rounds);
	}

	public long tokens() {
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
