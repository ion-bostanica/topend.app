package app.topend.api.dependency.application.port.in;

/** Without a profile there is no time zone, so no day to count. */
public class NoZone extends RuntimeException {

	public NoZone() {
		super("no time zone yet");
	}

}
