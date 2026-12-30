package app.topend.api.goals.adapter.in.web;

import app.topend.api.goals.application.port.in.GoalsUseCase;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.Measured;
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
 * Goals and the numbers typed for them (R41, R131, R135 to R137). The author of every record is the
 * signed-in owner, never a field of the body (R7).
 */
@RestController
public class GoalsController {

	private final GoalsUseCase goals;

	private final StandingsUseCase standings;

	public GoalsController(GoalsUseCase goals, StandingsUseCase standings) {
		this.goals = goals;
		this.standings = standings;
	}

	/** The whole Goals tab: goals and habits with their results, and the ended ones (R42, R45). */
	@GetMapping("/goals")
	public Mono<StandingAnswers.OverviewAnswer> overview() {
		return this.standings.overview().map(StandingAnswers.OverviewAnswer::of);
	}

	@GetMapping("/goals/{id}")
	public Mono<StandingAnswers.GoalEvidenceAnswer> goal(@PathVariable String id) {
		return this.standings.goal(id).map(StandingAnswers.GoalEvidenceAnswer::of);
	}

	/** Where a new goal on this measure would start (R132). */
	@GetMapping("/goals/now")
	public Mono<StandingAnswers.NowAnswer> now(@RequestParam(required = false) String measure,
			@RequestParam(required = false) String kind, @RequestParam(required = false) String how,
			@RequestParam(required = false) String plan) {
		return this.standings.now(new Measured.Draft(measure, kind, how, plan, null))
			.map(StandingAnswers.NowAnswer::of);
	}

	@GetMapping("/goals/choices")
	public Mono<StandingAnswers.ChoicesAnswer> choices() {
		return this.standings.choices()
			.map(choices -> new StandingAnswers.ChoicesAnswer(choices.kinds(), choices.plans()));
	}

	@PostMapping(value = "/goals", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> create(@RequestBody NewGoal goal, Authentication owner) {
		return Answers.version(this.goals.create(goal.id(), goal.versionId(), goal.version(), owner.getName()));
	}

	@PostMapping(value = "/goals/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> change(@PathVariable String id, @RequestBody Change change,
			Authentication owner) {
		return Answers.version(this.goals.change(id, change.versionId(), change.version(), owner.getName()));
	}

	@PostMapping(value = "/goals/{id}/end", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> end(@PathVariable String id, @RequestBody Answers.End end,
			Authentication owner) {
		return Answers.version(this.goals.end(id, end.versionId(), end.reason(), owner.getName()));
	}

	@DeleteMapping("/goals/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable String id, @RequestParam String versionId, Authentication owner) {
		return this.goals.remove(id, versionId, owner.getName());
	}

	@PutMapping(value = "/goals/order", consumes = MediaType.APPLICATION_JSON_VALUE)
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> order(@RequestBody Answers.Order order, Authentication owner) {
		return this.goals.order(order.ids(), owner.getName());
	}

	@PostMapping(value = "/goals/{id}/numbers", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedEntry>> number(@PathVariable String id, @RequestBody EntryDraft number,
			Authentication owner) {
		return Answers.entry(number.id(), this.goals.number(id, number, owner.getName()));
	}

	record NewGoal(String id, String versionId, GoalDraft version) {
	}

	record Change(String versionId, GoalDraft version) {
	}

}
