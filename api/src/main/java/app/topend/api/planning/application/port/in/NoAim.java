package app.topend.api.planning.application.port.in;

/** There is no active goal or habit a plan may serve (R162). */
public class NoAim extends RuntimeException {

	private final boolean hidden;

	public NoAim(boolean hidden) {
		super("no goal or habit to plan for");
		this.hidden = hidden;
	}

	/** Whether there is one that is measured by a medication, supplement or routine. */
	public boolean hidden() {
		return this.hidden;
	}

}
