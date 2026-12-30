package app.topend.api.wearable.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.SavedDay;
import reactor.core.publisher.Mono;

/** The saved nights and activities by day (R73). */
public interface WatchDaysUseCase {

	/**
	 * One entry for each date, oldest first. Without a profile it ends with
	 * {@link SyncUseCase.NotNow} {@code noZone}.
	 */
	Mono<List<Entry>> days(LocalDate from, LocalDate to);

	/** The kinds of activity that are saved, in the watch's own words and in their order. */
	Mono<List<String>> kinds();

	/**
	 * @param day {@link SavedDay#none} when it was never fetched
	 * @param activities in the order they began
	 */
	record Entry(SavedDay day, List<Activity> activities) {
	}

}
