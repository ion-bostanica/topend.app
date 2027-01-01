package app.topend.api.planning.adapter.in.web;

import java.time.Instant;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.planning.application.port.in.BreaksRules;
import app.topend.api.planning.application.port.in.Changed;
import app.topend.api.planning.application.port.in.NoAim;
import app.topend.api.planning.application.port.in.NoZone;
import app.topend.api.planning.application.port.in.Unknown;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** What every address of rules and plans answers when it cannot do what was asked. */
@RestControllerAdvice(assignableTypes = { OverviewController.class, PlanRequestsController.class,
		PlanRulesController.class, TrainingPlansController.class })
class PlanningProblems {

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(BreaksRules.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	BrokenProblem breaksRules(BreaksRules breaks) {
		return new BrokenProblem("broken", breaks.broken().stream().map(PlanningAnswers.BrokenRule::of).toList());
	}

	@ExceptionHandler(Changed.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	ChangedProblem changed(Changed changed) {
		return new ChangedProblem("changed", changed.at());
	}

	@ExceptionHandler(Unknown.class)
	@ResponseStatus(HttpStatus.NOT_FOUND)
	Problem unknown() {
		return new Problem(Refused.GONE);
	}

	@ExceptionHandler(NoZone.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem noZone() {
		return new Problem("noZone");
	}

	@ExceptionHandler(NoAim.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	NoAimProblem noAim(NoAim none) {
		return new NoAimProblem("noAim", none.hidden());
	}

	record Problem(String code) {
	}

	/** @param hidden whether there is one, but measured by a medication, supplement or routine */
	record NoAimProblem(String code, boolean hidden) {
	}

	record BrokenProblem(String code, List<PlanningAnswers.BrokenRule> broken) {
	}

	/** @param at when it was changed */
	record ChangedProblem(String code, Instant at) {
	}

}
