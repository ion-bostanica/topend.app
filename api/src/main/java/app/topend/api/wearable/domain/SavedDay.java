package app.topend.api.wearable.domain;

import java.time.Instant;
import java.time.LocalDate;

/**
 * A day as it is kept, also when the watch gave nothing for it.
 *
 * @param watchData whether the maker held data from the watch for the day
 * @param complete whether nothing more is expected for the day (R38)
 */
public record SavedDay(WatchDay day, boolean watchData, boolean complete, Instant savedAt) {

	public static SavedDay none(LocalDate date) {
		return new SavedDay(WatchDay.empty(date), false, false, null);
	}

	public LocalDate date() {
		return this.day.date();
	}

}
