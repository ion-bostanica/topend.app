package app.topend.api.planning.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import app.topend.api.planning.domain.TrainingPlanVersion.Action;

/**
 * Who a session comes from, read from the saved versions: a session has no id, so one that is trained
 * otherwise than before is the owner's from that save on.
 *
 * @param byOwner when the owner changed or added it, null for one as the AI wrote it
 * @param added whether it took no other session's place
 */
public record Origin(PlannedSession session, Instant byOwner, boolean added) {

	/** The sessions confirmed for a date. */
	public static List<Origin> confirmed(List<TrainingPlanVersion> saved, LocalDate date) {
		return of(saved, date).confirmed;
	}

	/** The sessions of a date in a plan that waits. */
	public static List<Origin> waiting(List<TrainingPlanVersion> saved, LocalDate date, String planId) {
		return of(saved, date).proposed.getOrDefault(planId, List.of());
	}

	private static History of(List<TrainingPlanVersion> saved, LocalDate date) {
		History history = new History();
		saved.stream().filter(version -> version.days().covers(date)).forEach(version -> history.add(version, date));
		return history;
	}

	private static final class History {

		private final Map<String, List<Origin>> proposed = new HashMap<>();

		private List<Origin> confirmed = List.of();

		void add(TrainingPlanVersion version, LocalDate date) {
			List<PlannedSession> sessions = version.days().on(date);
			if (version.action() == Action.propose) {
				this.proposed.put(version.planId(), after(this.confirmed, sessions, null));
			}
			else if (version.action() == Action.edit) {
				this.proposed.computeIfPresent(version.planId(),
						(_, before) -> after(before, sessions, version.savedAt()));
			}
			else if (version.sets().covers(date)) {
				this.confirmed = switch (version.action()) {
					case confirm -> after(this.proposed.getOrDefault(version.planId(), List.of()), sessions,
							version.savedAt());
					case change -> after(this.confirmed, sessions, version.savedAt());
					default -> List.of();
				};
			}
		}

		/** A session that was there keeps its origin; of the new ones, as many as are gone took their place. */
		private static List<Origin> after(List<Origin> before, List<PlannedSession> sessions, Instant byOwner) {
			List<Origin> left = new ArrayList<>(before);
			List<Origin> kept = new ArrayList<>();
			for (PlannedSession session : sessions) {
				Origin same = left.stream()
					.filter(old -> old.session().training().equals(session.training()))
					.findFirst()
					.orElse(null);
				left.remove(same);
				kept.add(same == null ? null : new Origin(session, same.byOwner(), same.added()));
			}
			int gone = left.size();
			List<Origin> after = new ArrayList<>();
			for (int i = 0; i < sessions.size(); i++) {
				Origin same = kept.get(i);
				after.add(same != null ? same
						: new Origin(sessions.get(i), byOwner, byOwner != null && gone-- <= 0));
			}
			return after;
		}

	}

}
