package app.topend.api.planning.application.port.in;

import java.util.List;

import app.topend.api.planning.domain.RuleVersion;
import reactor.core.publisher.Mono;

/**
 * The owner's rules for their plans: made, changed, removed and put in order (R49, R172). The ids come
 * from the device, so a call repeated with the same one saves nothing new. A change or a removal of a
 * version that is not the present one ends in {@link Changed}.
 */
public interface PlanRulesUseCase {

	/** The present version of each rule, in the owner's order. */
	Mono<List<RuleVersion>> rules();

	Mono<Saved> create(String ruleId, String versionId, RuleDraft draft, String author);

	/** @param after the version the device saw */
	Mono<Saved> change(String ruleId, String versionId, String after, RuleDraft draft, String author);

	/** @param after the version the device saw */
	Mono<Saved> remove(String ruleId, String versionId, String after, String author);

	/** The order last saved stands. */
	Mono<Void> order(List<String> ids, String author);

}
