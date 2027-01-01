package app.topend.api.planning.adapter.out.ai;

import java.io.InterruptedIOException;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;

import app.topend.api.ai.RoundMeter;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Answer;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.PlannedDay;
import app.topend.api.planning.domain.PlannedSession;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.client.ResponseEntity;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.converter.BeanOutputConverter;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * The one call both provider adapters share: structured output and no tools. The messages go as they
 * are, not as a template, since the owner's words can hold a brace. A failure is passed on without
 * what the provider said, so that no log can repeat it (R188).
 */
final class PlanAgent {

	private final ChatClient chat;

	PlanAgent(ChatModel model) {
		this.chat = ChatClient.builder(model).build();
	}

	Mono<PlanAi.Reply> write(PlanRecords records, String task) {
		return Mono.fromCallable(() -> {
			try {
				return ask(records, task);
			}
			catch (RuntimeException failed) {
				if (tookTooLong(failed)) {
					throw new TimeoutException("the AI took too long");
				}
				throw new PlanAi.NoAnswer();
			}
		}).subscribeOn(Schedulers.boundedElastic());
	}

	private PlanAi.Reply ask(PlanRecords records, String task) {
		RoundMeter rounds = new RoundMeter();
		ResponseEntity<ChatResponse, WrittenPlan> response = this.chat.prompt()
			.messages(new SystemMessage(PlanAi.INSTRUCTIONS), new UserMessage(records.text() + task))
			.advisors(rounds)
			.call()
			.responseEntity(new Lenient(), params -> params.useProviderStructuredOutput());
		String model = response.response() == null ? null : response.response().getMetadata().getModel();
		return new PlanAi.Reply(answer(response.entity(), records.labels()), StringUtils.hasText(model) ? model : null,
				rounds.tokens());
	}

	private static boolean tookTooLong(Throwable failed) {
		for (Throwable cause = failed; cause != null; cause = cause.getCause()) {
			if (cause instanceof InterruptedIOException) {
				return true;
			}
		}
		return false;
	}

	private static Answer answer(WrittenPlan plan, Map<String, AimResult> labels) {
		return plan == null ? null
				: new Answer(each(plan.days(), day -> new PlannedDay(read(day.date(), LocalDate::parse),
						each(day.sessions(), session -> session(session, labels)))), plan.reason());
	}

	private static PlannedSession session(WrittenPlan.Session session, Map<String, AimResult> labels) {
		AimResult serves = session.serves() == null ? null : labels.get(session.serves().strip());
		return new PlannedSession(read(session.start(), LocalTime::parse), kind(session.kind()),
				session.minutes() == null ? 0 : session.minutes(), session.effort(), session.reason(),
				serves == null ? null : serves.aim());
	}

	/** One too long for the owner to save again with a change of the plan counts as left out. */
	private static String kind(String kind) {
		return kind == null || kind.strip().length() > DayDraft.LONGEST_KIND ? null : kind.strip();
	}

	/** A part that is missing stays null in its place. */
	private static <T, R> List<R> each(List<T> parts, Function<T, R> read) {
		if (parts == null) {
			return null;
		}
		List<R> all = new ArrayList<>();
		parts.forEach(part -> all.add(part == null ? null : read.apply(part)));
		return all;
	}

	private static <R> R read(String text, Function<String, R> parse) {
		try {
			return text == null ? null : parse.apply(text.strip());
		}
		catch (DateTimeException unreadable) {
			return null;
		}
	}

	/** An answer that is not the JSON asked for, for example one that was cut off, is no plan, not a failure. */
	private static final class Lenient extends BeanOutputConverter<WrittenPlan> {

		private Lenient() {
			super(WrittenPlan.class);
		}

		@Override
		public WrittenPlan convert(String text) {
			try {
				return super.convert(text);
			}
			catch (RuntimeException unreadable) {
				return null;
			}
		}

	}

}
