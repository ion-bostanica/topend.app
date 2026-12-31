package app.topend.api.dependency.adapter.in.web;

import java.time.Instant;
import java.util.List;

import app.topend.api.dependency.application.port.in.DependencyUseCase;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Place;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Saved;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.UseDraft;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * The private tracks and their uses (R46, R144 to R147, R149, R158). Only the tracks and the uses of
 * one carry a name, a unit or an amount. The author of every record is the signed-in owner, never a
 * field of the body (R7).
 */
@RestController
public class DependencyController {

	private final DependencyUseCase dependency;

	public DependencyController(DependencyUseCase dependency) {
		this.dependency = dependency;
	}

	@GetMapping("/dependency/tracks")
	public Mono<TrackAnswers.TracksAnswer> tracks() {
		return this.dependency.tracks().map(TrackAnswers.TracksAnswer::of);
	}

	@GetMapping("/dependency/tracks/{id}/uses")
	public Mono<List<UseAnswer>> uses(@PathVariable String id) {
		return this.dependency.uses(id)
			.map(uses -> uses.stream().map(use -> new UseAnswer(use.id(), use.at(), use.amount())).toList());
	}

	/** All that Today may know (R149). */
	@GetMapping("/dependency/places")
	public Mono<List<Place>> places() {
		return this.dependency.places();
	}

	@PostMapping(value = "/dependency/tracks", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedVersion>> create(@RequestBody NewTrack track, Authentication owner) {
		return version(this.dependency.create(track.id(), track.versionId(), track.version(), owner.getName()));
	}

	@PostMapping(value = "/dependency/tracks/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedVersion>> change(@PathVariable String id, @RequestBody Change change,
			Authentication owner) {
		return version(this.dependency.change(id, change.versionId(), change.version(), owner.getName()));
	}

	@PostMapping(value = "/dependency/tracks/{id}/end", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedVersion>> end(@PathVariable String id, @RequestBody Step step,
			Authentication owner) {
		return version(this.dependency.end(id, step.versionId(), owner.getName()));
	}

	@PostMapping(value = "/dependency/tracks/{id}/resume", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedVersion>> resume(@PathVariable String id, @RequestBody Step step,
			Authentication owner) {
		return version(this.dependency.resume(id, step.versionId(), owner.getName()));
	}

	@DeleteMapping("/dependency/tracks/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable String id, @RequestParam String versionId, Authentication owner) {
		return this.dependency.remove(id, versionId, owner.getName());
	}

	@PostMapping(value = "/dependency/tracks/{id}/uses", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedUse>> use(@PathVariable String id, @RequestBody UseDraft use,
			Authentication owner) {
		return this.dependency.use(id, use, owner.getName())
			.map(repeated -> ResponseEntity.status(status(repeated)).body(new SavedUse(use.id())));
	}

	private static Mono<ResponseEntity<SavedVersion>> version(Mono<Saved> saving) {
		return saving.map(saved -> ResponseEntity.status(status(saved.repeated()))
			.body(new SavedVersion(saved.id(), saved.versionId())));
	}

	private static HttpStatus status(boolean repeated) {
		return repeated ? HttpStatus.OK : HttpStatus.CREATED;
	}

	/** @param amount null where the track had no unit */
	record UseAnswer(String id, Instant at, Double amount) {
	}

	record NewTrack(String id, String versionId, TrackDraft version) {
	}

	record Change(String versionId, TrackDraft version) {
	}

	record Step(String versionId) {
	}

	record SavedVersion(String id, String versionId) {
	}

	record SavedUse(String id) {
	}

}
