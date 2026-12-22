package app.topend.api.nutrition.adapter.in.web;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;

import app.topend.api.nutrition.application.port.in.NutritionDataUseCase;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/** The owner's export zip (R8) and erasure by part (R9, R66). */
@RestController
public class NutritionDataController {

	private static final int CHUNK = 64 * 1024;

	private final NutritionDataUseCase data;

	public NutritionDataController(NutritionDataUseCase data) {
		this.data = data;
	}

	@GetMapping("/nutrition/export")
	public ResponseEntity<Flux<DataBuffer>> export() {
		Flux<DataBuffer> zip = Flux.from(DataBufferUtils.outputStreamPublisher(this::write,
				DefaultDataBufferFactory.sharedInstance, Schedulers.boundedElastic()::schedule, CHUNK));
		return ResponseEntity.ok()
			.contentType(MediaType.parseMediaType("application/zip"))
			.header(HttpHeaders.CONTENT_DISPOSITION,
					ContentDisposition.attachment().filename("topend-export.zip").build().toString())
			.body(zip);
	}

	private void write(OutputStream out) {
		try {
			this.data.export(out);
		}
		catch (IOException failed) {
			throw new UncheckedIOException(failed);
		}
	}

	@DeleteMapping("/nutrition/data/{part}")
	public Mono<NutritionDataUseCase.Erased> erase(@PathVariable NutritionDataUseCase.Part part,
			@RequestParam(required = false) String confirm) {
		if (!part.name().equals(confirm)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "confirm must repeat the part to erase");
		}
		return this.data.erase(part);
	}

	@ExceptionHandler(NutritionDataUseCase.BackupsNotReplaced.class)
	@ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
	void backupsNotReplaced() {
	}

}
