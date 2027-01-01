package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * What a plan was asked for, and what its answer has to hold (R168).
 *
 * @param last the last day, the same as the first for a day plan
 * @param at the time of asking, by the owner's clock
 * @param confirmed what is confirmed now
 * @param active the goals and habits a session may serve
 */
public record Asked(PlanKind kind, LocalDate first, LocalDate last, LocalDateTime at, Days confirmed,
		Set<Aim> active) {

	static final int MOST_A_DAY = 3;

	/** Today's confirmed sessions that started before the time of asking; they stay in the plan (R175). */
	public List<PlannedSession> stays() {
		return dates().anyMatch(this.at.toLocalDate()::equals)
				? this.confirmed.on(this.at.toLocalDate())
					.stream()
					.filter(session -> isBeforeAsking(this.at.toLocalDate(), session))
					.toList()
				: List.of();
	}

	/** Whether the answer has every day and only sessions that can be; the ones that stay are not in it. */
	public boolean complete(Answer answer) {
		if (answer == null || answer.days() == null
				|| !answer.days().stream().allMatch(day -> day != null && day.date() != null && complete(day))) {
			return false;
		}
		return answer.days().stream().map(PlannedDay::date).sorted().toList().equals(dates().toList())
				&& (!mustSayWhy(answer) || said(answer.reason()));
	}

	/** The days of a complete answer, with the sessions that stay and each reason cut to its length. */
	public Days plan(Answer answer) {
		return Days.of(answer.days().stream().collect(Collectors.toMap(PlannedDay::date, this::whole)));
	}

	/** Why a complete day plan differs from what is confirmed for the day; null when it does not (R180). */
	public String reason(Answer answer) {
		return mustSayWhy(answer) ? Reason.cut(answer.reason()) : null;
	}

	Stream<LocalDate> dates() {
		return this.first.datesUntil(this.last.plusDays(1));
	}

	private boolean complete(PlannedDay day) {
		return day.sessions() != null && day.sessions().size() + stayingOn(day.date()).size() <= MOST_A_DAY
				&& day.sessions()
					.stream()
					.allMatch(session -> session != null && session.fits() && said(session.reason())
							&& this.active.contains(session.aim()) && !isBeforeAsking(day.date(), session));
	}

	private boolean isBeforeAsking(LocalDate date, PlannedSession session) {
		return date.atTime(session.start()).isBefore(this.at);
	}

	private List<PlannedSession> stayingOn(LocalDate date) {
		return date.equals(this.at.toLocalDate()) ? stays() : List.of();
	}

	private List<PlannedSession> whole(PlannedDay day) {
		Function<PlannedSession, PlannedSession> cut = session -> session.because(Reason.cut(session.reason()));
		return Stream.concat(stayingOn(day.date()).stream(), day.sessions().stream().map(cut)).toList();
	}

	private boolean mustSayWhy(Answer answer) {
		return this.kind == PlanKind.day && this.confirmed.covers(this.first)
				&& !training(plan(answer)).equals(training(this.confirmed));
	}

	private List<PlannedSession> training(Days days) {
		return days.on(this.first).stream().map(PlannedSession::training).toList();
	}

	private static boolean said(String reason) {
		return reason != null && !reason.isBlank();
	}

}
