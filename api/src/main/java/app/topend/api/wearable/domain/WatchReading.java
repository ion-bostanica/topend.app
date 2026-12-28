package app.topend.api.wearable.domain;

import java.time.LocalDate;
import java.util.List;
import java.util.Set;

/**
 * What the watch's maker answered for a range of days.
 *
 * @param days the days with at least one value, oldest first
 * @param failed the kinds that could not be read; their values are null or left out here, which says
 * nothing about what the watch recorded
 * @param daysWithWatchData the days for which the maker holds data from the watch; empty when
 * {@link WatchKind#restingHeartRate} failed
 */
public record WatchReading(List<WatchDay> days, List<Activity> activities, Set<WatchKind> failed,
		Set<LocalDate> daysWithWatchData) {

	public WatchReading {
		days = List.copyOf(days);
		activities = List.copyOf(activities);
		failed = Set.copyOf(failed);
		daysWithWatchData = Set.copyOf(daysWithWatchData);
	}

}
