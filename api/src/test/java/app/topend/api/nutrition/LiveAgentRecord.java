package app.topend.api.nutrition;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import java.util.concurrent.TimeoutException;

import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;

/**
 * What the live agent test measured, one {@code key=value} a line, for {@code .github/scripts/live-agent.sh}.
 * It holds numbers and fixed words only: the weekly run's log is public.
 */
record LiveAgentRecord(Path file) {

	static LiveAgentRecord fromEnvironment() {
		return new LiveAgentRecord(
				Path.of(System.getenv().getOrDefault("LIVE_AGENT_RECORD", "target/live-agent.properties")));
	}

	void answered(String photo, long foods, Duration time, long tokens) throws IOException {
		put(photo + ".foods", Long.toString(foods));
		put(photo + ".seconds", String.format(Locale.ROOT, "%.1f", time.toMillis() / 1000.0));
		if (tokens > 0) {
			put(photo + ".tokens", Long.toString(tokens));
		}
	}

	/** The services answered but the agent failed on the photo, so it gave no food. */
	void failed(String photo) throws IOException {
		put(photo + ".foods", "0");
	}

	void unmeasured(String reason) throws IOException {
		put("unmeasured", reason);
	}

	private void put(String key, String value) throws IOException {
		Files.createDirectories(this.file.toAbsolutePath().getParent());
		Files.writeString(this.file, key + "=" + value + "\n", StandardOpenOption.CREATE, StandardOpenOption.APPEND);
	}

	/** Why the AI service gave no answer; empty when the failure is the agent's own. */
	static Optional<String> noAnswer(Throwable failure) {
		for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
			if (cause instanceof AnthropicServiceException refused && isRefusal(refused)) {
				return Optional.of("the AI service answered " + refused.statusCode());
			}
			if (cause instanceof AnthropicIoException || cause instanceof TimeoutException) {
				return Optional.of("the AI service did not answer");
			}
		}
		return Optional.empty();
	}

	/** A 400 is the agent's own fault, except the one Anthropic sends when the spending limit or credit is used up. */
	private static boolean isRefusal(AnthropicServiceException answer) {
		int status = answer.statusCode();
		String message = String.valueOf(answer.getMessage());
		return status == 401 || status == 402 || status == 403 || status == 408 || status == 429 || status >= 500
				|| status == 400 && (message.contains("usage limits") || message.contains("credit balance"));
	}

}
