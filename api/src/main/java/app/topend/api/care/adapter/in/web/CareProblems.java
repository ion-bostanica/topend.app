package app.topend.api.care.adapter.in.web;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.domain.Refused;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** What every care address answers when it cannot do what was asked. */
@RestControllerAdvice(assignableTypes = { PlansController.class, DaysController.class })
class CareProblems {

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(PlansUseCase.NoZone.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem noZone() {
		return new Problem("noZone");
	}

	@ExceptionHandler(DaysUseCase.BadRange.class)
	@ResponseStatus(HttpStatus.BAD_REQUEST)
	Problem badRange() {
		return new Problem("range");
	}

	record Problem(String code) {
	}

}
