package app.topend.api.nutrition;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.TimeoutException;

import com.anthropic.core.JsonValue;
import com.anthropic.core.http.Headers;
import com.anthropic.errors.AnthropicInvalidDataException;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.BadRequestException;
import com.anthropic.errors.InternalServerException;
import com.anthropic.errors.UnauthorizedException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import static org.assertj.core.api.Assertions.assertThat;

class LiveAgentRecordTest {

	private static final Headers NONE = Headers.builder().build();

	@Test
	void writesOneNumberALine(@TempDir Path folder) throws Exception {
		LiveAgentRecord record = new LiveAgentRecord(folder.resolve("target/record"));

		record.answered("full-plate", 4, Duration.ofMillis(9_040), 12_345);
		record.answered("one-food", 1, Duration.ofMillis(4_649), 0);

		assertThat(Files.readAllLines(record.file())).containsExactly("full-plate.foods=4", "full-plate.seconds=9.0",
				"full-plate.tokens=12345", "one-food.foods=1", "one-food.seconds=4.6");
	}

	@Test
	void aServiceThatRefusesOrIsSilentIsNoAnswer() {
		assertThat(LiveAgentRecord.noAnswer(new IllegalStateException(
				InternalServerException.builder().statusCode(529).headers(NONE).body(body("Overloaded")).build())))
			.contains("the AI service answered 529");
		assertThat(LiveAgentRecord.noAnswer(UnauthorizedException.builder().headers(NONE).body(body("no")).build()))
			.contains("the AI service answered 401");
		assertThat(LiveAgentRecord.noAnswer(new AnthropicIoException("closed", null)))
			.contains("the AI service did not answer");
		assertThat(LiveAgentRecord.noAnswer(new RuntimeException(new TimeoutException())))
			.contains("the AI service did not answer");
	}

	@Test
	void aUsedUpSpendingLimitIsNoAnswer() {
		assertThat(LiveAgentRecord.noAnswer(badRequest("You have reached your specified API usage limits.")))
			.contains("the AI service answered 400");
		assertThat(LiveAgentRecord.noAnswer(badRequest("Your credit balance is too low to access the Anthropic API.")))
			.contains("the AI service answered 400");
	}

	@Test
	void aFaultOfTheAgentIsNotAMissingAnswer() {
		assertThat(LiveAgentRecord.noAnswer(badRequest("output_format: invalid schema"))).isEmpty();
		assertThat(LiveAgentRecord.noAnswer(new AnthropicInvalidDataException("unreadable", null))).isEmpty();
		assertThat(LiveAgentRecord.noAnswer(new IllegalStateException("not the schema"))).isEmpty();
	}

	private static BadRequestException badRequest(String message) {
		return BadRequestException.builder().headers(NONE).body(body(message)).build();
	}

	private static JsonValue body(String message) {
		return JsonValue.from(Map.of("type", "error", "error",
				Map.of("type", "invalid_request_error", "message", message)));
	}

}
