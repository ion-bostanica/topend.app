package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * One version of what a goal asks: the straight line from the start value on {@code from} to the target
 * on {@code end} (R132), or a number to keep.
 *
 * @param keep the margin to keep the target within, typed by the owner; null for a goal that reaches it
 * @param direction 1 when the wanted direction is up, -1 when it is down
 */
public record Line(LocalDate from, double start, double target, LocalDate end, Double keep, int direction) {

	public Line {
		if (!end.isAfter(from)) {
			throw new IllegalArgumentException("end must be after from");
		}
		if (keep != null && keep < 0) {
			throw new IllegalArgumentException("keep must not be negative");
		}
	}

	/** A line from the start value towards the target. */
	public Line(LocalDate from, double start, double target, LocalDate end, Double keep) {
		this(from, start, target, end, keep, target < start ? -1 : 1);
	}

	/**
	 * This line after {@code before}. The same target keeps its wanted direction, also when the start lies
	 * beyond the target by now; another target sets its own.
	 */
	Line after(Line before) {
		return keeps() || before.keeps() || before.target != this.target ? this
				: new Line(this.from, this.start, this.target, this.end, null, before.direction);
	}

	public boolean keeps() {
		return this.keep != null;
	}

	/** Whether it starts at or past its target, so that nothing is left to go. */
	private boolean startsReached() {
		return (this.start - this.target) * this.direction >= 0;
	}

	/** The value asked on {@code day}: the start value before the line, the target after it. */
	public double on(LocalDate day) {
		if (keeps() || startsReached()) {
			return this.target;
		}
		double share = (double) ChronoUnit.DAYS.between(this.from, day) / length();
		return this.start + (this.target - this.start) * Math.clamp(share, 0, 1);
	}

	/** The larger of a tenth of the whole change and the measure's smallest useful step. */
	public double margin(Measure measure) {
		return keeps() ? this.keep : Math.max(change() / 10, measure.step());
	}

	double change() {
		return startsReached() ? 0 : Math.abs(this.target - this.start);
	}

	long length() {
		return ChronoUnit.DAYS.between(this.from, this.end);
	}

}
