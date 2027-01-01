package app.topend.api.planning.adapter.out.ai;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;

import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.application.port.out.PlanAi.Reply;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Answer;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.Fixed;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.PlannedSession;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.core.env.StandardEnvironment;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * What reaches each provider for a plan with the shipped settings, and what is made of its answer, over
 * the real chat model classes and a server that stands in for the provider (R167, R188, R189).
 */
class PlanAdaptersTest {

	private static final JsonMapper JSON = JsonMapper.shared();

	private static final LocalDate THU = LocalDate.of(2027, 1, 7);

	private static final Aim GOAL = new Aim(Aim.Kind.goal, "goal-1");

	/** A name with what a template would read as a placeholder. */
	private static final PlanRecords RECORDS = new PlanRecords(THU,
			List.of(new AimResult(GOAL, "Secret {name} <b>", "reach 80 kg", "on track")), List.of(), List.of(), List.of(),
			List.of(), new Fixed(Collections.nCopies(DayOfWeek.values().length, DayType.easy), List.of()), List.of(),
			Days.NONE);

	private static final String PLAN = """
			{"reason":"","days":[{"date":"2027-01-07","sessions":[{"start":"18:00","kind":"Run","minutes":40,\
			"effort":"easy","reason":"A private reason.","serves":"g1"}]}]}""";

	private static final List<String> MODELS = List.of("org.springframework.ai.anthropic.AnthropicChatModel",
			"org.springframework.ai.openai.OpenAiChatModel");

	private final List<JsonNode> requests = new CopyOnWriteArrayList<>();

	private final ListAppender<ILoggingEvent> logged = new ListAppender<>();

	private final Logger root = logger(org.slf4j.Logger.ROOT_LOGGER_NAME);

	private Level before;

	private HttpServer server;

	private int status = 200;

	private String body;

	private static Logger logger(String name) {
		return (Logger) LoggerFactory.getLogger(name);
	}

	/** The levels of production: INFO, and what application.yaml sets. */
	@BeforeEach
	void start() throws IOException {
		StandardEnvironment shipped = new StandardEnvironment();
		ShippedPlanAi.shipped(shipped);
		this.before = this.root.getLevel();
		this.root.setLevel(Level.INFO);
		MODELS.forEach(model -> logger(model).setLevel(Level.toLevel(shipped.getProperty("logging.level." + model), null)));
		this.logged.start();
		this.root.addAppender(this.logged);
		this.server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		this.server.createContext("/", exchange -> {
			this.requests.add(JSON.readTree(exchange.getRequestBody().readAllBytes()));
			byte[] answer = this.body.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(this.status, answer.length);
			exchange.getResponseBody().write(answer);
			exchange.close();
		});
		this.server.start();
	}

	@AfterEach
	void stop() {
		this.server.stop(0);
		this.root.detachAppender(this.logged);
		this.root.setLevel(this.before);
		MODELS.forEach(model -> logger(model).setLevel(null));
	}

	private static String openAi(String choices) {
		return """
				{"id":"r-1","object":"chat.completion","created":1,"model":"gpt-6.1-terra","choices":%s,
				 "usage":{"prompt_tokens":3000,"completion_tokens":500,"total_tokens":3500}}""".formatted(choices);
	}

	private static String openAiSays(String text) {
		return openAi("""
				[{"index":0,"logprobs":null,"finish_reason":"stop",
				  "message":{"role":"assistant","refusal":null,"content":%s}}]""".formatted(JSON.writeValueAsString(text)));
	}

	private static String claude(String content) {
		return """
				{"id":"m-1","type":"message","role":"assistant","model":"claude-sonnet-5-6","stop_reason":"end_turn",
				 "stop_sequence":null,"content":%s,"usage":{"input_tokens":3000,"output_tokens":500}}""".formatted(content);
	}

	private static String claudeSays(String text) {
		return claude("""
				[{"type":"thinking","thinking":"","signature":"s"},{"type":"text","citations":null,"text":%s}]"""
			.formatted(JSON.writeValueAsString(text)));
	}

	private void ai(String provider, Consumer<PlanAi> work) {
		String url = "http://localhost:" + this.server.getAddress().getPort() + (provider.equals("openai") ? "/v1" : "");
		ShippedPlanAi.with(provider, work, "spring.ai." + provider + ".api-key=no-key",
				"spring.ai." + provider + ".base-url=" + url);
	}

	private Reply write(String provider) {
		Reply[] reply = new Reply[1];
		ai(provider, ai -> reply[0] = ai.write(RECORDS, "The task: {braces} stay.").block());
		return reply[0];
	}

	private void nothingPrivateIsLogged() {
		assertThat(this.logged.list).allSatisfy(event -> {
			assertThat(event.getFormattedMessage()).doesNotContain("Secret", "private", "The task", "18:00");
			assertThat(event.getThrowableProxy()).isNull();
		});
	}

	@Test
	void openAiIsAskedForAPlanOnItsOwnModelWithoutTemperatureToolsOrSaving() {
		this.body = openAiSays(PLAN);

		Reply reply = write("openai");

		assertThat(this.requests).singleElement().satisfies(request -> {
			assertThat(request.propertyNames()).containsExactlyInAnyOrder("model", "messages", "response_format", "store",
					"max_completion_tokens");
			assertThat(request.path("model").asString()).isEqualTo("gpt-6.1-terra");
			assertThat(request.path("store").isBoolean()).isTrue();
			assertThat(request.path("store").asBoolean()).isFalse();
			assertThat(request.path("response_format").path("type").asString()).isEqualTo("json_schema");
		});
		assertThat(reply.model()).isEqualTo("gpt-6.1-terra");
		assertThat(reply.tokens()).isEqualTo(3500);
		itIsThePlan(reply.answer());
	}

	@Test
	void claudeIsAskedWithoutToolsAndItsThinkingIsNotTheAnswer() {
		this.body = claudeSays(PLAN);

		Reply reply = write("anthropic");

		assertThat(this.requests).singleElement().satisfies(request -> {
			assertThat(request.path("model").asString()).isEqualTo("claude-sonnet-5-6");
			assertThat(request.has("tools")).isFalse();
			assertThat(request.has("temperature")).isFalse();
			assertThat(request.path("output_config").path("format").path("type").asString()).isEqualTo("json_schema");
		});
		assertThat(reply.model()).isEqualTo("claude-sonnet-5-6");
		assertThat(reply.tokens()).isEqualTo(3500);
		itIsThePlan(reply.answer());
	}

	private static void itIsThePlan(Answer answer) {
		assertThat(answer.days()).singleElement().satisfies(day -> {
			assertThat(day.date()).isEqualTo(THU);
			assertThat(day.sessions()).containsExactly(
					new PlannedSession(LocalTime.of(18, 0), "Run", 40, Effort.easy, "A private reason.", GOAL));
		});
	}

	@ParameterizedTest
	@ValueSource(strings = { "anthropic", "openai" })
	void theRecordsAndTheTaskGoAsTheyAreUnderInstructionsThatForbidMedicalAdvice(String provider) {
		this.body = provider.equals("openai") ? openAiSays(PLAN) : claudeSays(PLAN);

		write(provider);

		assertThat(this.requests.getFirst().toString()).contains("Secret {name} <b>", "The task: {braces} stay.",
				"Never name, add or change a medicine, a supplement or a dose", "no other medical advice");
		nothingPrivateIsLogged();
	}

	@ParameterizedTest
	@ValueSource(strings = { "anthropic", "openai" })
	void aProviderThatAnswers500GetsExactlyOneCall(String provider) {
		this.status = 500;
		this.body = "{\"error\":{\"type\":\"api_error\",\"message\":\"Secret {name}\"}}";

		assertThatThrownBy(() -> write(provider)).isInstanceOf(PlanAi.NoAnswer.class).hasNoCause();

		assertThat(this.requests).hasSize(1);
		nothingPrivateIsLogged();
	}

	@ParameterizedTest
	@ValueSource(strings = { "anthropic", "openai" })
	void anEmptyAnswerIsNoPlanAndTheRequestIsNotLogged(String provider) {
		this.body = provider.equals("openai") ? openAi("[]") : claude("[]");

		assertThat(write(provider).answer()).isNull();

		assertThat(this.requests).hasSize(1);
		nothingPrivateIsLogged();
	}

	@ParameterizedTest
	@ValueSource(strings = { "anthropic", "openai" })
	void anAnswerThatWasCutOffIsNoPlanAndIsNotLogged(String provider) {
		String cut = PLAN.substring(0, 150);
		this.body = provider.equals("openai") ? openAiSays(cut) : claudeSays(cut);

		assertThat(write(provider).answer()).isNull();
		nothingPrivateIsLogged();
	}

	@Test
	void aPartThatIsMissingOrNamedWronglyIsLeftOut() {
		this.body = openAiSays("""
				{"reason":null,"days":[null,{"date":"Thursday","sessions":null},{"date":"2027-01-07","sessions":[null,
				 {"start":"24:30","kind":"%s","minutes":null,"effort":null,"reason":null,"serves":"g9"}]}]}"""
			.formatted("x".repeat(81)));

		Answer answer = write("openai").answer();

		assertThat(answer.days()).hasSize(3);
		assertThat(answer.days().get(0)).isNull();
		assertThat(answer.days().get(1).date()).isNull();
		assertThat(answer.days().get(1).sessions()).isNull();
		assertThat(answer.days().get(2).sessions()).containsExactly(null,
				new PlannedSession(null, null, 0, null, null, null));
	}

}
