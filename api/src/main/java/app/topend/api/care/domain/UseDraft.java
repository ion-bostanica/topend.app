package app.topend.api.care.domain;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;

import app.topend.api.device.DeviceRecord;
import app.topend.api.device.Refused;

/**
 * A logged use as the device sends it, unchecked; also a change of one or, with {@code removed}, its
 * removal.
 *
 * @param ageMs how long ago it was logged, changed or removed
 */
public record UseDraft(String id, String after, String useId, String planId, String versionId, LocalDate date,
		String time, Double amount, String unit, Boolean removed, Long ageMs) {

	/** Whether {@code saved}, found under this id, is this record, sent before. */
	public boolean repeats(Use saved) {
		return saved.useId().equals(this.useId) && saved.planId().equals(this.planId);
	}

	/**
	 * The record to save. A use that stands on the day can be changed also when the plan is not
	 * offered there any more, and a removal is always taken.
	 *
	 * @param saved every record of the plan
	 * @param same every record of this use
	 * @param local the owner's date and time now
	 */
	public Use use(List<PlanVersion> saved, List<Use> same, LocalDateTime local, Instant now, Instant savedAt,
			String author) {
		if (this.date == null || !PlanDraft.savable(this.date)) {
			throw new Refused("date");
		}
		LocalTime at = checkedTime();
		Plan plan = Plan.of(saved).orElseThrow(() -> new Refused(Refused.GONE));
		boolean routine = PlanVersion.named(saved, this.versionId).kind() == Kind.routine;
		if (same.stream().anyMatch(use -> !use.planId().equals(this.planId))) {
			throw new Refused("useId");
		}
		boolean removal = Boolean.TRUE.equals(this.removed);
		if (!removal) {
			if (this.date.atTime(at).isAfter(local)) {
				throw new Refused("ahead");
			}
			boolean stands = Use.standing(same).stream().anyMatch(use -> use.date().equals(this.date));
			if (!stands && plan.versionOn(this.date).filter(version -> version.offeredOn(this.date)).isEmpty()) {
				throw new Refused("notOffered");
			}
		}
		return new Use(this.id, this.after, this.useId, this.planId, this.versionId, this.date, at,
				routine ? null : checkedAmount(), routine ? null : checkedUnit(), removal,
				DeviceRecord.made(now, this.ageMs), author, savedAt);
	}

	private LocalTime checkedTime() {
		try {
			return LocalTime.parse(this.time == null ? "" : this.time);
		}
		catch (DateTimeException notATime) {
			throw new Refused("time");
		}
	}

	private Double checkedAmount() {
		if (this.amount == null || !(this.amount > 0) || !Double.isFinite(this.amount)) {
			throw new Refused("amount");
		}
		return this.amount;
	}

	private String checkedUnit() {
		if (this.unit == null || !PlanDraft.UNITS.contains(this.unit)) {
			throw new Refused("unit");
		}
		return this.unit;
	}

}
