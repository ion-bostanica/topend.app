package app.topend.api.care.domain;

import java.time.LocalTime;
import java.util.List;

/**
 * An item as a version of its plan lists it on one day; a mark keeps it (R91).
 *
 * @param amount null for a routine, like {@code unit}
 * @param parts how many parts of that day the version is due in
 */
public record MadeFor(Kind kind, String name, Double amount, String unit, int parts, LocalTime time, String note,
		List<PlanVersion.Step> steps) {

	public MadeFor {
		steps = steps == null ? List.of() : List.copyOf(steps);
	}

}
