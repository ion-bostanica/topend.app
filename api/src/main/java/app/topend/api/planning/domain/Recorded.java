package app.topend.api.planning.domain;

import java.util.List;

/** What was recorded on a day, beside its plan; it says nothing about a session (R182). */
public record Recorded(State state, List<Trained> activities) {

	public enum State {

		recorded,

		/** The data of the day are complete and hold no activity. */
		nothing,

		/** An activity can still come, or there is no watch. */
		nothingYet

	}

}
