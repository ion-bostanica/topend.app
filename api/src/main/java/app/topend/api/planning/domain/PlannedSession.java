package app.topend.api.planning.domain;

import java.time.LocalTime;

/**
 * One session of a plan. Its start and length are read by the clock on the wall, also in a night in
 * which the clock changes. Nothing is checked here, since an answer of the AI is held in it too:
 * {@link #fits} does that.
 *
 * @param reason why it is there; null for one the owner made
 */
public record PlannedSession(LocalTime start, String kind, int minutes, Effort effort, String reason, Aim aim) {

	static final int DAY = 24 * 60;

	/** Whether it has every part R161 asks for and ends by midnight; the reason is not looked at. */
	public boolean fits() {
		return this.start != null && this.start.equals(LocalTime.of(this.start.getHour(), this.start.getMinute()))
				&& this.kind != null && !this.kind.isBlank() && this.effort != null && this.aim != null
				&& this.minutes > 0 && this.minutes <= DAY - from();
	}

	/** The minute of the day it starts in. */
	int from() {
		return minuteOf(this.start);
	}

	/** The minute of the day it ends in; midnight is 1440. */
	int to() {
		return from() + this.minutes;
	}

	/** What is trained and when, without the reason for it. */
	PlannedSession training() {
		return because(null);
	}

	PlannedSession because(String other) {
		return new PlannedSession(this.start, this.kind, this.minutes, this.effort, other, this.aim);
	}

	static int minuteOf(LocalTime time) {
		return time.getHour() * 60 + time.getMinute();
	}

}
