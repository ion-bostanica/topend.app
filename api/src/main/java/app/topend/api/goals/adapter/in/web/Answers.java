package app.topend.api.goals.adapter.in.web;

import java.util.List;

import app.topend.api.goals.application.port.in.Saved;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import reactor.core.publisher.Mono;

/** What goals and habits take and answer alike: 201 for a new record, 200 for a repeated one. */
final class Answers {

	private Answers() {
	}

	static Mono<ResponseEntity<SavedVersion>> version(Mono<Saved> saving) {
		return saving.map(saved -> ResponseEntity.status(status(saved.repeated()))
			.body(new SavedVersion(saved.id(), saved.versionId())));
	}

	static Mono<ResponseEntity<SavedEntry>> entry(String id, Mono<Boolean> saving) {
		return saving.map(repeated -> ResponseEntity.status(status(repeated)).body(new SavedEntry(id)));
	}

	private static HttpStatus status(boolean repeated) {
		return repeated ? HttpStatus.OK : HttpStatus.CREATED;
	}

	record SavedVersion(String id, String versionId) {
	}

	record SavedEntry(String id) {
	}

	record End(String versionId, String reason) {
	}

	record Order(List<String> ids) {
	}

}
