package app.topend.api.nutrition.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.nutrition.domain.weight.WeighInDraft;
import app.topend.api.nutrition.domain.weight.WeighIns;
import reactor.core.publisher.Mono;

/**
 * One body weight per date (R43, R129). The ids come from the device, so a call repeated with the same
 * id saves nothing new. Without a profile every call ends in {@link TargetsUseCase.NoProfile}.
 */
public interface WeighInsUseCase {

	/** The weight that stands on each date, newest first. */
	Mono<List<WeighIns.Weighed>> weighIns();

	/** Saves a weigh-in, or a change of one. */
	Mono<Saved> save(WeighInDraft draft, String author);

	/** Takes the weight off a date; one that has none stays as it is. The only one left is refused. */
	Mono<Void> remove(LocalDate date, String id, String author);

	/**
	 * @param repeated whether it was saved before
	 * @param changed the past days whose food target it changed (R130)
	 */
	record Saved(boolean repeated, List<WeighIns.Range> changed) {
	}

}
