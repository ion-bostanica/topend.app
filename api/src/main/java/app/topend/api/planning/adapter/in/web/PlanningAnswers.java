package app.topend.api.planning.adapter.in.web;

import app.topend.api.planning.application.port.in.Saved;
import app.topend.api.planning.domain.Broken;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import reactor.core.publisher.Mono;

/** What rules and plans answer alike: 201 for a new record, 200 for a repeated one. */
final class PlanningAnswers {

	private PlanningAnswers() {
	}

	static Mono<ResponseEntity<SavedVersion>> version(Mono<Saved> saving) {
		return saving.map(saved -> ResponseEntity.status(saved.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
			.body(new SavedVersion(saved.id(), saved.versionId())));
	}

	record SavedVersion(String id, String versionId) {
	}

	/**
	 * @param id the rule
	 * @param why the days or sessions that break it
	 */
	record BrokenRule(String id, String words, String why) {

		static BrokenRule of(Broken broken) {
			return new BrokenRule(broken.rule().id(), broken.rule().words(), broken.why());
		}

	}

}
