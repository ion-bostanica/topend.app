package app.topend.api.planning.domain;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** A rule the owner confirmed a plan against, and when they first did (R83). */
public record Overridden(String ruleId, Instant at) {

	/**
	 * The overrides a confirm or a change is saved with: each earlier one, with its first time, for as
	 * long as the plan still breaks the rule, then the ones that are new.
	 *
	 * @param earlier the overrides the plan was last saved with, none for a first confirm
	 * @param sent the days that are confirmed or changed now
	 * @param plan every day of the plan as it stands afterwards, the days sent among them
	 * @param confirmed what is confirmed before this save
	 */
	public static List<Overridden> after(List<Overridden> earlier, Days sent, Days plan, Days confirmed,
			List<Rule> rules, Instant now) {
		Set<String> standing = ids(RuleCheck.standing(plan, confirmed, rules)).collect(Collectors.toSet());
		List<Overridden> kept = earlier.stream().filter(one -> standing.contains(one.ruleId())).toList();
		Stream<Overridden> added = ids(RuleCheck.broken(sent, confirmed, rules))
			.filter(id -> kept.stream().noneMatch(one -> one.ruleId().equals(id)))
			.map(id -> new Overridden(id, now));
		return Stream.concat(kept.stream(), added).toList();
	}

	private static Stream<String> ids(List<Broken> broken) {
		return broken.stream().map(one -> one.rule().id());
	}

}
