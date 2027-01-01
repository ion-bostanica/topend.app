package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.stream.Collectors;

/** What the AI is asked for beside the records, in plain lines, and why its last answer did not do. */
public final class PlanTask {

	private PlanTask() {
	}

	public static String of(Asked asked) {
		StringBuilder text = new StringBuilder("\nThe task:\n");
		text.append(asked.kind() == PlanKind.day ? "Write the plan for this day: "
				: "Write the plan for these days, each once: ")
			.append(asked.dates().map(RecordsText::day).collect(Collectors.joining(", ")))
			.append(".\n");
		LocalDate today = asked.at().toLocalDate();
		if (asked.dates().anyMatch(today::equals)) {
			text.append(earliest(asked.at()));
			stays(text, asked.stays());
		}
		if (asked.kind() == PlanKind.day && asked.confirmed().covers(asked.first())) {
			text.append("A plan is confirmed for this day. When yours differs from it, say why in \"reason\".\n");
		}
		return text.toString();
	}

	/** A session starts on a full minute, so the first one that is not over is the next. */
	private static String earliest(LocalDateTime at) {
		LocalDateTime minute = at.truncatedTo(ChronoUnit.MINUTES);
		LocalDateTime first = minute.equals(at) ? minute : minute.plusMinutes(1);
		return first.toLocalDate().equals(at.toLocalDate())
				? "Today no session may start before " + first.toLocalTime() + ".\n"
				: "Today takes no session any more.\n";
	}

	private static void stays(StringBuilder text, List<PlannedSession> stays) {
		if (stays.isEmpty()) {
			return;
		}
		text.append("These sessions of today stay and count; do not answer them again: ")
			.append(stays.stream()
				.map(session -> session.start() + " " + RecordsText.line(session.kind()) + ", " + session.minutes()
						+ " min, " + session.effort())
				.collect(Collectors.joining("; ")))
			.append(". Beside them today takes at most ")
			.append(Asked.MOST_A_DAY - stays.size())
			.append(" more.\n");
	}

	/** The task once more, with each broken rule and the days or sessions that break it (R50). */
	public static String afterBroken(Asked asked, List<Broken> broken) {
		return of(asked) + "Your last plan broke these rules. Write it again so that every rule holds:\n" + broken.stream()
			.map(one -> "- " + RecordsText.line(one.rule().words()) + ": " + RecordsText.line(one.why()) + "\n")
			.collect(Collectors.joining());
	}

	public static String afterIncomplete(Asked asked) {
		return of(asked) + "Your last plan was not complete. Write it again with every day of the task once and no other,"
				+ " every part of each session, a label from the list for what it serves, and no session that starts too"
				+ " early or runs past midnight.\n";
	}

}
