package app.topend.api.nutrition.adapter.in.web;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.domain.AiError;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import org.springframework.core.io.buffer.DataBufferLimitException;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.codec.multipart.FilePart;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;

/**
 * Proposals, meals, days and AI error (ADR 0011 as amended). The author of every record is
 * the signed-in owner, never a field of the request body (R7).
 */
@RestController
public class NutritionController {

	// Providers cap images anyway (Anthropic 5MB, OpenAI 20MB) — bigger uploads are rejected, never buffered
	static final int MAX_PHOTO_BYTES = 10 * 1024 * 1024;

	static final int MAX_DAYS = 366;

	private final ConsumptionUseCase consumptions;

	public NutritionController(ConsumptionUseCase consumptions) {
		this.consumptions = consumptions;
	}

	@PostMapping(value = "/nutrition/proposals", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
	@ResponseStatus(HttpStatus.CREATED)
	public Mono<ProposalView> proposeFromPhoto(@RequestPart("photo") FilePart photo,
			@RequestPart(name = "takenAt", required = false) String takenAt, Authentication owner) {
		String mimeType = photo.headers().getContentType() != null ? photo.headers().getContentType().toString()
				: MediaType.IMAGE_JPEG_VALUE;
		Instant taken = parseInstant(takenAt);
		return DataBufferUtils.join(photo.content(), MAX_PHOTO_BYTES).map(buffer -> {
			byte[] bytes = new byte[buffer.readableByteCount()];
			buffer.read(bytes);
			DataBufferUtils.release(buffer);
			return bytes;
		})
			.flatMap(bytes -> this.consumptions.proposeFromPhoto(bytes, mimeType, taken, owner.getName()))
			.map(ProposalView::of);
	}

	@PostMapping(value = "/nutrition/proposals", consumes = MediaType.APPLICATION_JSON_VALUE)
	@ResponseStatus(HttpStatus.CREATED)
	public Mono<ProposalView> proposeFromText(@RequestBody TextRequest request, Authentication owner) {
		if (request.text() == null || request.text().isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "text must not be blank");
		}
		return this.consumptions.proposeFromText(request.text().strip(), owner.getName()).map(ProposalView::of);
	}

	@PostMapping("/nutrition/proposals/{id}/reject")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> reject(@PathVariable String id) {
		return this.consumptions.reject(id);
	}

	@GetMapping(value = "/nutrition/photos/{id}", produces = MediaType.IMAGE_JPEG_VALUE)
	public Mono<byte[]> photo(@PathVariable String id) {
		return this.consumptions.photo(id);
	}

	@PostMapping(value = "/nutrition/meals", consumes = MediaType.APPLICATION_JSON_VALUE)
	@ResponseStatus(HttpStatus.CREATED)
	public Mono<Meal> confirm(@RequestBody MealRequest request, Authentication owner) {
		if (request.proposalId() == null || request.proposalId().isBlank()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "proposalId is required");
		}
		return this.consumptions.confirm(request.proposalId(), request.eatenAt(), items(request), owner.getName());
	}

	@PutMapping(value = "/nutrition/meals/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Meal> correct(@PathVariable String id, @RequestBody MealRequest request, Authentication owner) {
		return this.consumptions.correct(id, request.eatenAt(), items(request), owner.getName());
	}

	@DeleteMapping("/nutrition/meals/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> delete(@PathVariable String id, Authentication owner) {
		return this.consumptions.delete(id, owner.getName());
	}

	@GetMapping("/nutrition/days")
	public Mono<List<ConsumptionUseCase.Day>> days(@RequestParam LocalDate from, @RequestParam LocalDate to,
			@RequestParam(defaultValue = "UTC") String zone) {
		ZoneId zoneId;
		try {
			zoneId = ZoneId.of(zone);
		}
		catch (DateTimeException invalid) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "unknown zone " + zone);
		}
		if (to.isBefore(from) || from.plusDays(MAX_DAYS - 1).isBefore(to)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "from..to must be 1 to " + MAX_DAYS + " days");
		}
		return this.consumptions.days(from, to, zoneId);
	}

	@GetMapping("/nutrition/ai-error")
	public Mono<AiError.Averages> aiError() {
		return this.consumptions.aiError();
	}

	@ExceptionHandler(DataBufferLimitException.class)
	@ResponseStatus(HttpStatus.CONTENT_TOO_LARGE)
	void photoTooLarge() {
		// multipart limits in application.yaml cap a photo at 10MB — the AI providers reject larger images anyway
	}

	@ExceptionHandler(ConsumptionUseCase.NotFound.class)
	@ResponseStatus(HttpStatus.NOT_FOUND)
	void notFound() {
	}

	@ExceptionHandler(ConsumptionUseCase.Conflict.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	void conflict() {
	}

	@ExceptionHandler(ConsumptionUseCase.ProposalTimedOut.class)
	@ResponseStatus(HttpStatus.GATEWAY_TIMEOUT)
	void timedOut() {
	}

	private static List<ConsumptionProposal.Item> items(MealRequest request) {
		if (request.items() == null || request.items().isEmpty()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "items must not be empty");
		}
		return request.items();
	}

	private static Instant parseInstant(String value) {
		if (value == null || value.isBlank()) {
			return null;
		}
		try {
			return Instant.parse(value.strip());
		}
		catch (DateTimeException invalid) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "takenAt must be an ISO instant");
		}
	}

	record TextRequest(String text) {
	}

	record MealRequest(String proposalId, Instant eatenAt, List<ConsumptionProposal.Item> items) {
	}

	/** The stored proposal as the app reads it; {@code photo} is the URL of the reduced copy. */
	public record ProposalView(String id, MealProposal.Source source, String provider, String model, long durationMs,
			long tokens, List<ConsumptionProposal.Item> items, Meal.Totals totals, double confidence, String photo,
			String text, MealProposal.Status status, Instant takenAt, Instant createdAt) {

		static ProposalView of(MealProposal proposal) {
			return new ProposalView(proposal.id(), proposal.source(), proposal.provider(), proposal.model(),
					proposal.durationMs(), proposal.tokens(), proposal.items(), proposal.totals(),
					proposal.confidence(),
					proposal.photoId() == null ? null : "/api/nutrition/photos/" + proposal.photoId(), proposal.text(),
					proposal.status(), proposal.takenAt(), proposal.createdAt());
		}

	}

}
