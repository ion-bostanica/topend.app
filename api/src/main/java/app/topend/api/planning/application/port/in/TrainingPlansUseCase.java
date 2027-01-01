package app.topend.api.planning.application.port.in;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.planning.domain.Broken;
import app.topend.api.planning.domain.Confirmed;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.Written;
import reactor.core.publisher.Mono;

/** Week and day plans: checked, proposed, and answered by the owner (R52, R83, R174 to R178, R180). */
public interface TrainingPlansUseCase {

	Mono<Plans> plans();

	/** The rules these days break or make worse, in the owner's order; days that are over are left out. */
	Mono<List<Broken>> check(List<DayDraft> days);

	/**
	 * Saves what the AI wrote as the plan of its kind that waits for the owner. The caller holds the
	 * gate since it checked the plan, so the rules it is saved with are the ones it was checked against.
	 */
	Mono<Saved> propose(Proposal proposal, String author);

	/**
	 * Saves the owner's answer to a plan, or a change of a confirmed one. A repeated id saves nothing
	 * new; what was changed since ends in {@link Changed}, a rule that is broken and not named in
	 * {@link BreaksRules}.
	 */
	Mono<Saved> save(String planId, PlanDraft draft, String author);

	/**
	 * What is confirmed and what waits, as of the owner's {@code today}.
	 *
	 * @param saved every version, in the order they were saved
	 * @param waiting the plans that wait for an answer (R176)
	 */
	record Plans(LocalDate today, ZoneId zone, List<TrainingPlanVersion> saved, Confirmed confirmed,
			List<TrainingPlanVersion> waiting) {

		/** The version that set one of the plan's days last, which a save has to name; null without one. */
		public String seen(String planId) {
			return this.confirmed.lastOn(TrainingPlanVersion.datesNamed(planId, this.saved))
				.map(TrainingPlanVersion::id)
				.orElse(null);
		}

	}

	record Proposal(String id, String planId, PlanKind kind, Days days, Written written) {
	}

	/**
	 * What the device sent.
	 *
	 * @param after the last version of this plan the device saw
	 * @param seen the version the device saw as the last to set one of the plan's days, or null
	 * @param action edit, confirm, change, reject or remove
	 * @param days the days that are edited, confirmed or changed; the other days of a waiting plan stay
	 * as they are, those of a confirmed one are not saved again. For a removal the days to remove, or
	 * null for all
	 * @param broken the ids of the rules the owner saw as broken
	 */
	record PlanDraft(String id, String after, String seen, String action, List<DayDraft> days,
			List<String> broken) {
	}

}
