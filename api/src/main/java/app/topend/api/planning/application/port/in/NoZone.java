package app.topend.api.planning.application.port.in;

/** Without a profile there is no time zone, so no "today". */
public class NoZone extends RuntimeException {

	public NoZone() {
		super("no time zone yet");
	}

}
