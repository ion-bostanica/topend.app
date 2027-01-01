package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.util.List;

/**
 * What the watch gave for a day.
 *
 * @param complete whether the day is over and nothing more is expected for it
 * @param night null when none was recorded
 * @param activities in the order they began
 */
public record WatchedDay(LocalDate date, boolean complete, Slept night, List<Trained> activities) {

	public Recorded recorded() {
		if (!this.activities.isEmpty()) {
			return new Recorded(Recorded.State.recorded, this.activities);
		}
		return new Recorded(this.complete ? Recorded.State.nothing : Recorded.State.nothingYet, List.of());
	}

}
