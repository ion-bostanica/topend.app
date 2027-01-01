package app.topend.api.planning.domain;

/**
 * A rule as it was when a plan was checked, kept in the plan (R49, R172).
 *
 * @param checked false for guidance, which the app never checks
 */
public record KeptRule(String ruleId, String versionId, RuleForm form, String words, boolean checked) {

	public static KeptRule of(RuleVersion version) {
		Rule rule = version.rule();
		return new KeptRule(version.ruleId(), version.id(), version.form(), rule.words(), rule.checked());
	}

	public Rule rule() {
		return this.form.rule(this.ruleId);
	}

}
