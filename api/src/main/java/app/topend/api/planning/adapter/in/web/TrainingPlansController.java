package app.topend.api.planning.adapter.in.web;

import java.util.List;

import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/** The check of a plan and the owner's answers to it (R52, R83, R174 to R178). */
@RestController
public class TrainingPlansController {

	private final TrainingPlansUseCase plans;

	public TrainingPlansController(TrainingPlansUseCase plans) {
		this.plans = plans;
	}

	@PostMapping(value = "/planning/check", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<CheckAnswer> check(@RequestBody Check check) {
		return this.plans.check(check.days())
			.map(broken -> new CheckAnswer(broken.stream().map(PlanningAnswers.BrokenRule::of).toList()));
	}

	@PostMapping(value = "/planning/plans/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<PlanningAnswers.SavedVersion>> save(@PathVariable String id,
			@RequestBody TrainingPlansUseCase.PlanDraft draft, Authentication owner) {
		return PlanningAnswers.version(this.plans.save(id, draft, owner.getName()));
	}

	record Check(List<DayDraft> days) {
	}

	record CheckAnswer(List<PlanningAnswers.BrokenRule> broken) {
	}

}
