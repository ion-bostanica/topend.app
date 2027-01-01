package app.topend.api.nutrition.adapter.out.ai;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.List;
import java.util.Queue;
import java.util.concurrent.CopyOnWriteArrayList;

import app.topend.api.nutrition.adapter.out.fdc.FdcClient;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.ai.model.openai.autoconfigure.OpenAiChatAutoConfiguration;
import org.springframework.ai.model.tool.autoconfigure.ToolCallingAutoConfiguration;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.io.FileSystemResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** What reaches OpenAI for a meal with the shipped settings, read on a server that stands in for it (R189, ADR 0027). */
class OpenAiMealRequestTest {

	private static final JsonMapper JSON = JsonMapper.shared();

	private static final String SEARCH = """
			{"role":"assistant","content":null,"refusal":null,"tool_calls":[{"id":"c-1","type":"function",
			 "function":{"name":"searchFoods","arguments":"{\\"queries\\":[\\"boiled egg\\"]}"}}]}""";

	private static final String MEAL = """
			{"role":"assistant","refusal":null,"content":"{\\"items\\":[{\\"name\\":\\"boiled egg\\",\\"fdcId\\":null,\
			\\"quantity\\":100,\\"unit\\":\\"g\\",\\"confidence\\":0.7}],\\"confidence\\":0.6}"}""";

	private final List<JsonNode> requests = new CopyOnWriteArrayList<>();

	private final Queue<String> answers = new ArrayDeque<>();

	private HttpServer openAi;

	private static String completion(String message, String finish, int tokens) {
		return """
				{"id":"r-1","object":"chat.completion","created":1,"model":"gpt-6-luna","choices":[{"index":0,
				 "logprobs":null,"finish_reason":"%s","message":%s}],
				 "usage":{"prompt_tokens":%d,"completion_tokens":100,"total_tokens":%d}}"""
			.formatted(finish, message, tokens, tokens + 100);
	}

	@BeforeEach
	void start() throws IOException {
		this.answers.add(completion(SEARCH, "tool_calls", 8000));
		this.answers.add(completion(MEAL, "stop", 9000));
		this.openAi = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		this.openAi.createContext("/", exchange -> {
			this.requests.add(JSON.readTree(exchange.getRequestBody().readAllBytes()));
			byte[] answer = this.answers.remove().getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, answer.length);
			exchange.getResponseBody().write(answer);
			exchange.close();
		});
		this.openAi.start();
	}

	@AfterEach
	void stop() {
		this.openAi.stop(0);
	}

	private VisionExtractionPort.Extraction read(String words) {
		VisionExtractionPort.Extraction[] read = new VisionExtractionPort.Extraction[1];
		new ApplicationContextRunner()
			.withConfiguration(
					AutoConfigurations.of(ToolCallingAutoConfiguration.class, OpenAiChatAutoConfiguration.class))
			.withInitializer(context -> {
				try {
					new YamlPropertySourceLoader()
						.load("shipped", new FileSystemResource("src/main/resources/application.yaml"))
						.forEach(context.getEnvironment().getPropertySources()::addLast);
				}
				catch (IOException unreadable) {
					throw new UncheckedIOException(unreadable);
				}
			})
			.withPropertyValues("spring.ai.openai.api-key=no-key",
					"spring.ai.openai.base-url=http://localhost:" + this.openAi.getAddress().getPort() + "/v1")
			.run(context -> read[0] = new OpenAiExtractionAdapter(context.getBean(OpenAiChatModel.class),
					Mockito.mock(FdcClient.class))
				.extractFromText(words)
				.block());
		return read[0];
	}

	@Test
	void everyRoundNamesTheModelWithoutReasoningAndAsksNotToSaveTheAnswer() {
		VisionExtractionPort.Extraction extraction = read("two boiled eggs");

		assertThat(extraction.model()).isEqualTo("gpt-6-luna");
		assertThat(extraction.tokens()).isEqualTo(8100 + 9100);
		assertThat(extraction.proposal().items()).singleElement()
			.satisfies(item -> assertThat(item.name()).isEqualTo("boiled egg"));
		assertThat(this.requests).hasSize(2).allSatisfy(request -> {
			assertThat(request.path("model").asString()).isEqualTo("gpt-6-luna");
			assertThat(request.path("reasoning_effort").asString()).isEqualTo("none");
			assertThat(request.path("store").isBoolean()).isTrue();
			assertThat(request.path("store").asBoolean()).isFalse();
			assertThat(request.path("max_completion_tokens").asInt()).isEqualTo(16384);
			assertThat(request.path("tools").get(0).path("function").path("name").asString()).isEqualTo("searchFoods");
			assertThat(request.path("response_format").path("type").asString()).isEqualTo("json_schema");
		});
	}

	@Test
	void noRoundHoldsASettingBeyondTheOnesTheModelTakes() {
		read("two boiled eggs");

		assertThat(this.requests).hasSize(2)
			.allSatisfy(request -> assertThat(request.propertyNames()).containsExactlyInAnyOrder("model", "messages",
					"tools", "response_format", "reasoning_effort", "store", "max_completion_tokens"));
	}

}
