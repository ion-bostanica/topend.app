package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

/**
 * One version of what a goal asks: the straight line from the start value on {@code from} to the target
 * on {@code end} (R132), or a number to keep.
 *
 * @param keep the margin to keep the target within, typed by the owner; null for a goal that reaches it
 */
public record Line(LocalDate from, double start, double target, LocalDate end, Double keep) {

	public Line {
		if (!end.isAfter(from)) {
			throw new IllegalArgumentException("end must be after from");
		}
		if (keep != null && keep < 0) {
			throw new IllegalArgumentException("keep must not be negative");
		}
	}

	public boolean keeps() {
		return this.keep != null;
	}

	/** The value asked on {@code day}: the start value before the line, the target after it. */
	public double on(LocalDate day) {
		if (keeps()) {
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
		return Math.abs(this.target - this.start);
	}

	/** 1 when the wanted direction is up, -1 when it is down. */
	int direction() {
		return this.target < this.start ? -1 : 1;
	}

	long length() {
		return ChronoUnit.DAYS.between(this.from, this.end);
	}

}
