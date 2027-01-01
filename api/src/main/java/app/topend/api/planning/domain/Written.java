package app.topend.api.planning.domain;

import java.util.List;

/**
 * How a proposal came about; its later versions leave it out.
 *
 * @param reason why a day plan differs from what was confirmed for the day (R180), or null
 * @param builtFrom the records it was built from
 * @param aims the goals and habits it was built from, by reference (R165, R186)
 */
public record Written(String reason, List<BuiltFrom> builtFrom, List<Aim> aims, Made made) {

	/** One kind of record, with the days it reached back, 0 for one taken as it was, and how many there were. */
	public record BuiltFrom(String kind, int days, int number) {
	}

}
