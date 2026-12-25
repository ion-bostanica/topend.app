package app.topend.api.data.adapter.in.web;

import java.io.IOException;
import java.io.OutputStream;
import java.io.UncheckedIOException;

import app.topend.api.data.application.port.in.DataUseCase;
import org.springframework.core.io.buffer.DataBuffer;
import org.springframework.core.io.buffer.DataBufferUtils;
import org.springframework.core.io.buffer.DefaultDataBufferFactory;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Flux;
import reactor.core.scheduler.Schedulers;

/** The owner's export zip (R8). */
@RestController
public class DataController {

	private static final int CHUNK = 64 * 1024;

	private final DataUseCase data;

	public DataController(DataUseCase data) {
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

}
