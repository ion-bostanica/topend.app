package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.List;

/**
 * Where a goal stands, with what it rests on (R42).
 *
 * @param stop why the source gives nothing new; null unless the state is {@code stopped}
 * @param now the average that was judged, or the latest typed number; null without a value
 * @param line the line's average over {@code days}, or its value on {@code until} without a value
 * @param gap how far {@code now} is from the line, positive in the wanted direction; for a kept number
 * the distance from it, never positive; null without a value
 * @param until the last day looked at: today, or the deadline once it passed
 * @param days the days that count, oldest first
 * @param moved the change in the wanted direction over the last 28 days, null where it is not judged
 * @param asked what the line asks in 28 days, null where {@code moved} is
 */
public record Standing(State state, StopReason stop, Double now, double line, Double gap, double margin,
		LocalDate until, List<LocalDate> days, Double moved, Double asked) {

	public enum State {

		ahead, onTrack, atRisk, offTrack, stalled, notEnoughData,

		/** At or past the target before the deadline. */
		reachedEarly,

		/** The deadline passed. */
		reached, notReached,

		stopped

	}

}
