package app.topend.api.planning.adapter.in.web;

import java.time.DayOfWeek;
import java.util.List;

import app.topend.api.planning.application.port.in.PlanRulesUseCase;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.domain.Rule;
import app.topend.api.planning.domain.RuleForm;
import app.topend.api.planning.domain.RuleVersion;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * The owner's rules for their plans (R49, R172). The author of every record is the signed-in owner,
 * never a field of the body (R7).
 */
@RestController
public class PlanRulesController {

	private final PlanRulesUseCase rules;

	public PlanRulesController(PlanRulesUseCase rules) {
		this.rules = rules;
	}

	@GetMapping("/planning/rules")
	public Mono<RulesAnswer> rules() {
		return this.rules.rules().map(rules -> new RulesAnswer(rules.stream().map(RuleAnswer::of).toList()));
	}

	@PostMapping(value = "/planning/rules", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<PlanningAnswers.SavedVersion>> create(@RequestBody NewRule rule, Authentication owner) {
		return PlanningAnswers
			.version(this.rules.create(rule.id(), rule.versionId(), rule.version(), owner.getName()));
	}

	@PostMapping(value = "/planning/rules/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<PlanningAnswers.SavedVersion>> change(@PathVariable String id,
			@RequestBody Change change, Authentication owner) {
		return PlanningAnswers.version(
				this.rules.change(id, change.versionId(), change.after(), change.version(), owner.getName()));
	}

	/**
	 * @param versionId the id of the removal, made on the device
	 * @param after the version the device saw
	 */
	@DeleteMapping("/planning/rules/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable String id, @RequestParam(required = false) String versionId,
			@RequestParam(required = false) String after, Authentication owner) {
		return this.rules.remove(id, versionId, after, owner.getName()).then();
	}

	@PutMapping(value = "/planning/rules/order", consumes = MediaType.APPLICATION_JSON_VALUE)
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> order(@RequestBody Order order, Authentication owner) {
		return this.rules.order(order.ids(), owner.getName());
	}

	record NewRule(String id, String versionId, RuleDraft version) {
	}

	record Change(String versionId, String after, RuleDraft version) {
	}

	record Order(List<String> ids) {
	}

	record RulesAnswer(List<RuleAnswer> rules) {
	}

	/**
	 * @param words the rule as the owner reads it
	 * @param checked false for guidance
	 */
	record RuleAnswer(String id, String versionId, RuleForm.Type type, Integer least, List<DayOfWeek> days,
			Integer most, String from, String to, String text, String words, boolean checked) {

		static RuleAnswer of(RuleVersion version) {
			RuleForm form = version.form();
			Rule rule = version.rule();
			return new RuleAnswer(version.ruleId(), version.id(), form.type(), form.least(), form.days(), form.most(),
					form.from(), form.to(), form.text(), rule.words(), rule.checked());
		}

	}

}
