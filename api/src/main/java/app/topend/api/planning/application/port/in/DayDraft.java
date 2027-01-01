package app.topend.api.planning.application.port.in;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.Reason;

/**
 * One day of a plan as the device sent it.
 *
 * @param sessions none for a rest day
 */
public record DayDraft(LocalDate date, List<SessionDraft> sessions) {

	static final int MOST_A_DAY = 3;

	public static final int LONGEST_KIND = 80;

	/**
	 * @param start by the clock on the wall, as HH:mm
	 * @param effort hard or easy
	 * @param reason the one the AI gave, or null for a session the owner made
	 */
	public record SessionDraft(String start, String kind, Integer minutes, String effort, String reason,
			AimDraft aim) {

		private PlannedSession session() {
			LocalTime at = Sent.time(this.start, "start");
			if (this.kind == null || this.kind.isBlank() || this.kind.strip().length() > LONGEST_KIND) {
				throw new Refused("kind");
			}
			Effort how = Sent.oneOf(Effort.values(), this.effort, "effort");
			if (this.aim == null) {
				throw new Refused("aim");
			}
			DeviceIds.check(this.aim.id(), "aim");
			PlannedSession session = new PlannedSession(at, this.kind.strip(),
					this.minutes == null ? 0 : this.minutes, how,
					this.reason == null || this.reason.isBlank() ? null : Reason.cut(this.reason),
					new Aim(Sent.oneOf(Aim.Kind.values(), this.aim.kind(), "aim"), this.aim.id()));
			if (!session.fits()) {
				throw new Refused("minutes");
			}
			return session;
		}

	}

	/** @param kind goal or habit */
	public record AimDraft(String kind, String id) {
	}

	/** The days with their sessions; each date once. */
	public static Days days(List<DayDraft> drafts) {
		Map<LocalDate, List<PlannedSession>> days = new HashMap<>();
		for (DayDraft draft : drafts) {
			if (draft == null || draft.date() == null || days.containsKey(draft.date())) {
				throw new Refused("days");
			}
			List<SessionDraft> sessions = draft.sessions() == null ? List.of() : draft.sessions();
			if (sessions.size() > MOST_A_DAY || sessions.stream().anyMatch(Objects::isNull)) {
				throw new Refused("sessions");
			}
			days.put(draft.date(), sessions.stream().map(SessionDraft::session).toList());
		}
		return Days.of(days);
	}

}
