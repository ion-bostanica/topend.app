package app.topend.api.nutrition.adapter.in.web;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.domain.weight.WeighInDraft;
import app.topend.api.nutrition.domain.weight.WeighIns;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * The weigh-ins (R43, R129, R130). The author of every record is the signed-in owner, never a field of
 * the body (R7).
 */
@RestController
public class WeighInsController {

	private final WeighInsUseCase weighIns;

	public WeighInsController(WeighInsUseCase weighIns) {
		this.weighIns = weighIns;
	}

	@GetMapping("/nutrition/weigh-ins")
	public Mono<List<WeighInAnswer>> weighIns() {
		return this.weighIns.weighIns()
			.map(all -> all.stream()
				.map(each -> new WeighInAnswer(each.id(), each.date(), each.kg(), all.size() == 1))
				.toList());
	}

	@PostMapping(value = "/nutrition/weigh-ins", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> save(@RequestBody WeighInDraft weighIn, Authentication owner) {
		return this.weighIns.save(weighIn, owner.getName())
			.map(saved -> ResponseEntity.status(saved.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
				.body(new SavedAnswer(weighIn.id(), saved.changed())));
	}

	@DeleteMapping("/nutrition/weigh-ins/{date}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable LocalDate date, @RequestParam String id, Authentication owner) {
		return this.weighIns.remove(date, id, owner.getName());
	}

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(TargetsUseCase.NoProfile.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem noZone() {
		return new Problem("noZone");
	}

	/** @param only whether it is the only one left, which cannot be removed */
	record WeighInAnswer(String id, LocalDate date, double kg, boolean only) {
	}

	record SavedAnswer(String id, List<WeighIns.Range> changed) {
	}

	record Problem(String code) {
	}

}
