package app.topend.api.dependency.adapter.in.web;

import app.topend.api.dependency.application.port.in.DependencyUseCase;
import app.topend.api.dependency.application.port.in.NoZone;
import app.topend.api.device.Refused;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** A problem answers a code and nothing of what was sent (R149). */
@RestControllerAdvice(assignableTypes = DependencyController.class)
class DependencyProblems {

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(DependencyUseCase.Unknown.class)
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
