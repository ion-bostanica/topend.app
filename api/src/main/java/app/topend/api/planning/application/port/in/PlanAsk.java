package app.topend.api.planning.application.port.in;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;

import app.topend.api.planning.domain.PlanKind;

/**
 * What the owner asked for, as the device sent it (R160).
 *
 * @param kind week or day; a day plan is for today
 * @param week of a week plan: {@code now} for this week from today on, or {@code next}
 */
public record PlanAsk(String id, String kind, String week) {

	enum Week {

		now, next

	}

	public Span span(LocalDate today) {
		PlanKind asked = Sent.oneOf(PlanKind.values(), this.kind, "kind");
		if (asked == PlanKind.day) {
			return new Span(asked, today, today);
		}
		LocalDate monday = today.with(TemporalAdjusters.next(DayOfWeek.MONDAY));
		return switch (Sent.oneOf(Week.values(), this.week, "week")) {
			case now -> new Span(asked, today, monday.minusDays(1));
			case next -> new Span(asked, monday, monday.plusDays(6));
		};
	}

	/** @param last the same as the first for a day plan */
	public record Span(PlanKind kind, LocalDate first, LocalDate last) {
	}

}
