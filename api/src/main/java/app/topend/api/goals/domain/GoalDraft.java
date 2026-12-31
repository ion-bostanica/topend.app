package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.Objects;

import app.topend.api.device.Refused;
import app.topend.api.goals.domain.GoalVersion.Type;
import app.topend.api.goals.domain.Version.Action;
import app.topend.api.goals.domain.Version.Stamp;

/**
 * A goal as the form sends it, unchecked; also a change of one, which can leave out the measure and
 * the type. A field that does not belong to the measure or the type is left out, not refused.
 *
 * @param how what training is counted in: sessions, minutes, km, kcal or load
 * @param type reach or keep
 * @param start where it stands today, in the unit of {@link Measure}
 */
public record GoalDraft(String measure, String kind, String how, String plan, String unit, String name, String type,
		Double start, Double target, LocalDate end, Double margin) {

	private static final int NAME = 60;

	GoalVersion first(Stamp stamp) {
		Measured measured = measured().checked();
		if (measured.measure() == Measure.tick) {
			throw new Refused("measure");
		}
		return version(measured, Fields.oneOf(Type.values(), this.type, "type"), null, stamp);
	}

	/** A changed target, deadline or margin starts a new line today; a changed name keeps the line (R135). */
	GoalVersion after(GoalVersion latest, Stamp stamp) {
		latest.measured().requireKeptBy(measured());
		if (this.type != null && !this.type.equals(latest.type().name())) {
			throw new Refused("type");
		}
		return version(latest.measured(), latest.type(), latest, stamp);
	}

	private Measured.Draft measured() {
		return new Measured.Draft(this.measure, this.kind, this.how, this.plan, this.unit);
	}

	private GoalVersion version(Measured measured, Type checkedType, GoalVersion latest, Stamp stamp) {
		String checkedName = measured.measure() == Measure.typed ? Fields.required(this.name, NAME, "name")
				: Fields.optional(this.name, NAME, "name");
		Double checkedTarget = measured.checked(this.target, "target");
		LocalDate checkedEnd = Fields.date(this.end, "end");
		Double checkedMargin = checkedType == Type.keep ? checkedMargin() : null;
		boolean sameLine = latest != null && latest.target().equals(checkedTarget) && latest.end().equals(checkedEnd)
				&& Objects.equals(latest.margin(), checkedMargin);
		LocalDate from = sameLine ? latest.from() : stamp.savedOn();
		if (!checkedEnd.isAfter(from)) {
			throw new Refused("end");
		}
		Double checkedStart = sameLine ? latest.start() : checkedStart(measured, checkedType);
		// The deadline of a goal that stands on its target by now can still move.
		boolean sameTarget = latest != null && latest.target().equals(checkedTarget);
		if (checkedType == Type.reach && !sameTarget && checkedStart.equals(checkedTarget)) {
			throw new Refused("target");
		}
		return new GoalVersion(stamp.id(), stamp.of(), Action.version, measured, checkedName, checkedType, from,
				checkedStart, checkedTarget, checkedEnd, checkedMargin, null, stamp.savedOn(), stamp.author(),
				stamp.savedAt());
	}

	/** A number that is kept has no line to start, so it can do without. */
	private Double checkedStart(Measured measured, Type checkedType) {
		return this.start == null && checkedType == Type.keep ? null : measured.checked(this.start, "start");
	}

	private Double checkedMargin() {
		if (this.margin == null || !(this.margin > 0) || !Double.isFinite(this.margin)) {
			throw new Refused("margin");
		}
		return this.margin;
	}

}
