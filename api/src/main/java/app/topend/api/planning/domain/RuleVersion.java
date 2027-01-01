package app.topend.api.planning.domain;

import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * One saved record of a rule, never changed afterwards (R172).
 *
 * @param ruleId the rule it is of, the same in all its versions
 * @param after the version it takes the place of, null for the first
 * @param form null for a removal
 */
public record RuleVersion(String id, String ruleId, String after, Action action, RuleForm form, String author,
		Instant savedAt) {

	public enum Action {

		version, removal

	}

	public Rule rule() {
		return this.form.rule(this.ruleId);
	}

	/**
	 * The present version of every rule that was not removed, in the owner's order; those the order does
	 * not name come last, the oldest first.
	 *
	 * @param saved every version, in the order they were saved
	 */
	public static List<RuleVersion> present(List<RuleVersion> saved, List<String> order) {
		Map<String, RuleVersion> last = new LinkedHashMap<>();
		saved.forEach(version -> last.put(version.ruleId(), version));
		return last.values()
			.stream()
			.filter(version -> version.action() == Action.version)
			.sorted(Comparator.comparingInt(version -> {
				int place = order.indexOf(version.ruleId());
				return place < 0 ? order.size() : place;
			}))
			.toList();
	}

}
