package app.topend.api.data.application.port.in;

import java.io.IOException;
import java.io.OutputStream;

/** Export of the records of every feature (R8, R68, R95). */
public interface DataUseCase {

	/**
	 * Writes the export zip: one JSON file per record kind and {@code photos/<id>.jpg}. Blocks
	 * while it writes; a failure leaves the zip without its directory, so it never opens as whole.
	 */
	void export(OutputStream out) throws IOException;

	enum Part {

		meals, targets, care, sleep, goals, dependency, plans, all;

		public boolean covers(Part other) {
			return this == all || this == other;
		}

	}

}
