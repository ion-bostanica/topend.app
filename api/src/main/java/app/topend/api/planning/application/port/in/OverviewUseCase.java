package app.topend.api.planning.application.port.in;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.Origin;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.Recorded;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.Written;
import reactor.core.publisher.Mono;

/** Everything the week plan in Body and the day plan on Today show, in one answer. */
public interface OverviewUseCase {

	Mono<Overview> overview();

	/**
	 * @param aims the goals and habits a plan may serve now, then the others that a plan here serves
	 * @param hidden whether an active one is left out because of what it is measured by (R162)
	 * @param days from Monday of this week to Sunday of the next
	 * @param confirmed each plan that is confirmed for one of these days
	 * @param waiting the plans that wait for an answer, at most one of a kind
	 * @param running the requests that are being written, at most one of a kind
	 * @param outcomes why the last request of a kind, asked today, gave no plan
	 */
	record Overview(LocalDate today, ZoneId zone, List<Served> aims, boolean hidden, List<Day> days,
			List<ConfirmedPlan> confirmed, List<WaitingPlan> waiting, List<PlanRequest> running,
			List<Outcome> outcomes) {
	}

	/** @param named null when it was removed or erased (R186) */
	record Served(Aim aim, Named named) {
	}

	/**
	 * @param planId the plan that set the day last; null for a day without a plan
	 * @param type null for a day without a plan
	 * @param recorded of today and of a planned day that is over, else null (R182)
	 */
	record Day(LocalDate date, String planId, DayType type, List<Origin> sessions, Recorded recorded) {
	}

	/**
	 * What every plan shows of itself.
	 *
	 * @param last its last version, with the rules it was checked against
	 * @param seen the version that set one of its days last, or null; a save names it
	 * @param touched whether its sessions differ from what the AI wrote
	 */
	record About(TrainingPlanVersion last, String seen, Written written, boolean touched) {
	}

	/**
	 * @param dates its days in this and the next week
	 * @param changedAt when one of its days was changed or removed last, or null
	 * @param before of a day plan, what was confirmed for its day until then; null without a plan
	 */
	record ConfirmedPlan(About about, List<LocalDate> dates, Instant confirmedAt, Instant changedAt,
			List<PlannedSession> before) {
	}

	record WaitingPlan(About about, List<WaitingDay> days) {
	}

	record WaitingDay(LocalDate date, DayType type, List<WaitingSession> sessions) {
	}

	/** @param stays whether it started before the plan was asked for (R175) */
	record WaitingSession(Origin origin, boolean stays) {
	}

	/** @param rule the rule that kept failing, as the owner read it, or null */
	record Outcome(PlanRequest request, String rule) {
	}

}
