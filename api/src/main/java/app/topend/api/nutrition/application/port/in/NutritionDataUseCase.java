package app.topend.api.nutrition.application.port.in;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Map;

import reactor.core.publisher.Mono;

/** Export and erasure of every meal and target record (R8, R9, R68). */
public interface NutritionDataUseCase {

	/**
	 * Writes the export zip: one JSON file per record kind and {@code photos/<id>.jpg}. Blocks
	 * while it writes; a failure leaves the zip without its directory, so it never opens as whole.
	 */
	void export(OutputStream out) throws IOException;

	/** Erases the part's records, then has the backups replaced; runs to its end once started. */
	Mono<Erased> erase(Part part);

	enum Part {

		meals, targets, all;

		public boolean covers(Part other) {
			return this == all || this == other;
		}

	}

	/** How many records of each kind were erased. */
	record Erased(Map<String, Long> erased) {
	}

	/** The backups cannot be replaced, so the erase is not complete. */
	class BackupsNotReplaced extends RuntimeException {

		public BackupsNotReplaced(Throwable cause) {
			super("backups cannot be replaced", cause);
		}

	}

}
