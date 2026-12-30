package app.topend.api.goals.adapter.in.web;

import app.topend.api.device.Refused;
import app.topend.api.goals.application.port.in.NoZone;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** What every address of goals and habits answers when it cannot do what was asked. */
@RestControllerAdvice(assignableTypes = { GoalsController.class, HabitsController.class })
class GoalsProblems {

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(StandingsUseCase.Unknown.class)
	@ResponseStatus(HttpStatus.NOT_FOUND)
	Problem unknown() {
		return new Problem(Refused.GONE);
	}

	@ExceptionHandler(NoZone.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem noZone() {
		return new Problem("noZone");
	}

	record Problem(String code) {
	}

}
