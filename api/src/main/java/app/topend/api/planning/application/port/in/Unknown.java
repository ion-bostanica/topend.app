package app.topend.api.planning.application.port.in;

/** No rule or plan has this id, or it was removed, answered or erased, or its last day is over. */
public class Unknown extends RuntimeException {

	public Unknown() {
		super("no such rule or plan");
	}

}
