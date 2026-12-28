package app.topend.api.data.application.port.out;

import java.time.Instant;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import reactor.core.publisher.Mono;

/**
 * What a feature does around an erase of its part, for one that saves records by itself. Such a
 * feature is a bean of this type; both steps can run more than once (R122, R127).
 */
public interface EraseSteps {

	/** The part whose erases the feature hears of; never {@link Part#all}. */
	Part part();

	/**
	 * Runs before the erase has its instant and is saved: what the feature saved until this ended is
	 * erased with the rest. When it fails, nothing is erased.
	 *
	 * @param asked the part the owner asked to erase, which can be {@link Part#all}
	 */
	Mono<Void> beforeErase(Part asked);

	/**
	 * Runs when every record is back, before the erase counts as undone. When it fails, the undo goes
	 * on later and runs it again.
	 *
	 * @param erasedAt the instant of the erase that was undone
	 */
	Mono<Void> afterUndo(Instant erasedAt);

}
