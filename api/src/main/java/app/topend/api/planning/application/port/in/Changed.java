package app.topend.api.planning.application.port.in;

import java.time.Instant;

/** What the device saw was changed, replaced or removed since, so nothing is saved over it (R178). */
public class Changed extends RuntimeException {

	private final Instant at;

	public Changed(Instant at) {
		super("changed since it was read");
		this.at = at;
	}

	/** When it was changed. */
	public Instant at() {
		return this.at;
	}

}
