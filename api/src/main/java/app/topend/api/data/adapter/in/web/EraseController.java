package app.topend.api.data.adapter.in.web;

import java.time.Instant;
import java.util.Map;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.in.EraseUseCase.Progress;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Erase by part, undo and Delete now (R105, R106). 202 says that the work is saved and goes on by
 * itself.
 */
@RestController
public class EraseController {

	private final EraseUseCase erases;

	public EraseController(EraseUseCase erases) {
		this.erases = erases;
	}

	@DeleteMapping("/nutrition/data/{part}")
	public Mono<ResponseEntity<ErasedView>> erase(@PathVariable Part part,
			@RequestParam(required = false) String confirm, @AuthenticationPrincipal OidcUser owner) {
		requireSame(part.name(), confirm);
		return this.erases.erase(part, owner.getSubject())
			.map(erased -> ResponseEntity.status(status(erased.progress()))
				.body(new ErasedView(erased.erase().id(), erased.erase().part(), erased.erase().erasedAt(),
						erased.erase().deleteAt(), erased.counts())));
	}

	@GetMapping("/data/erases")
	public Flux<EraseUseCase.Open> open() {
		return this.erases.open();
	}

	@PostMapping("/data/erases/{id}/undo")
	public Mono<ResponseEntity<Void>> undo(@PathVariable String id) {
		return this.erases.undo(id).map(progress -> ResponseEntity.status(status(progress)).build());
	}

	@DeleteMapping("/data/erases/{id}")
	public Mono<ResponseEntity<Void>> deleteNow(@PathVariable String id,
			@RequestParam(required = false) String confirm) {
		requireSame(id, confirm);
		return this.erases.deleteNow(id).map(progress -> ResponseEntity.status(status(progress)).build());
	}

	private static void requireSame(String wanted, String confirm) {
		if (!wanted.equals(confirm)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "confirm must repeat what to erase");
		}
	}

	private static HttpStatus status(Progress progress) {
		return progress == Progress.done ? HttpStatus.OK : HttpStatus.ACCEPTED;
	}

	@ExceptionHandler(EraseUseCase.UnknownErase.class)
	@ResponseStatus(HttpStatus.NOT_FOUND)
	void unknown() {
	}

	@ExceptionHandler(EraseUseCase.AlreadyDeleted.class)
	@ResponseStatus(HttpStatus.GONE)
	void alreadyDeleted() {
	}

	@ExceptionHandler(EraseUseCase.GoesTheOtherWay.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	void goesTheOtherWay() {
	}

	@ExceptionHandler({ EraseUseCase.BackupsNotReplaced.class, EraseUseCase.StillErasing.class })
	@ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
	void notNow() {
	}

	/** {@code erased} counts the records per kind. */
	public record ErasedView(String id, Part part, Instant erasedAt, Instant deleteAt, Map<String, Long> erased) {
	}

}
