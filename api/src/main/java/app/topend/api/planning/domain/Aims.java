package app.topend.api.planning.domain;

import java.util.List;

/**
 * The goals and habits a plan may know (R163).
 *
 * @param known active ones in the owner's order, goals first, then ended ones
 * @param hidden whether an active one is measured by a medication, supplement or routine; which one is
 * not told
 */
public record Aims(List<Named> known, boolean hidden) {

	public List<Named> active() {
		return this.known.stream().filter(Named::active).toList();
	}

}
