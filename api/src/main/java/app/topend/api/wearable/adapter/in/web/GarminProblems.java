package app.topend.api.wearable.adapter.in.web;

import app.topend.api.wearable.application.port.in.SyncUseCase;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** What a Garmin address answers when it cannot do what was asked. */
@RestControllerAdvice(assignableTypes = { GarminController.class, WatchDaysController.class })
class GarminProblems {

	@ExceptionHandler(SyncUseCase.NotNow.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem notNow(SyncUseCase.NotNow problem) {
		return new Problem(problem.code());
	}

	@ExceptionHandler(SyncUseCase.Invalid.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem invalid(SyncUseCase.Invalid problem) {
		return new Problem(problem.code());
	}

	@ExceptionHandler(SyncUseCase.Unreachable.class)
	@ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
	Problem unreachable(SyncUseCase.Unreachable problem) {
		return new Problem(problem.code());
	}

	record Problem(String code) {
	}

}
