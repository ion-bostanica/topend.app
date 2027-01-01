package app.topend.api.planning.application.port.in;

import java.util.List;

import app.topend.api.planning.domain.Broken;

/** The plan breaks a rule the owner was not shown as broken (R83). */
public class BreaksRules extends RuntimeException {

	private final List<Broken> broken;

	public BreaksRules(List<Broken> broken) {
		super("breaks " + broken.size() + " rules");
		this.broken = List.copyOf(broken);
	}

	/** Every rule it breaks, in the owner's order. */
	public List<Broken> broken() {
		return this.broken;
	}

}
