package app.topend.api.wearable.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Set;

/**
 * A day as it is kept, also when the watch gave nothing for it.
 *
 * @param watchData whether the maker held data from the watch for the day
 * @param complete whether nothing more is expected for the day (R38)
 * @param batteryAsked whether the maker was asked for the Body Battery that the readings of the day do
 * not give, and answered; it is not asked for that again
 */
public record SavedDay(WatchDay day, boolean watchData, boolean complete, Instant savedAt, boolean batteryAsked) {

	public static SavedDay none(LocalDate date) {
		return new SavedDay(WatchDay.empty(date), false, false, null, false);
	}

	/** This day after it was read again. */
	public SavedDay readAgain(WatchDay read, Set<WatchKind> failed, boolean watchData, boolean complete, Instant now) {
		return new SavedDay(this.day.readAgain(read, failed), watchData, complete, now,
				this.batteryAsked && this.day.keepsBattery(read));
	}

	/**
	 * This day with more Body Battery where it has none. A day that is not complete is asked for again,
	 * because the maker may still get its values.
	 */
	public SavedDay withBattery(BodyBattery more, boolean answered) {
		return new SavedDay(this.day.withBattery(more), this.watchData, this.complete, this.savedAt,
				this.batteryAsked || answered && this.complete);
	}

	public LocalDate date() {
		return this.day.date();
	}

}
