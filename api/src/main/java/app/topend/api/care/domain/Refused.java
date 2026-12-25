package app.topend.api.care.domain;

/** What the owner sent cannot be saved; {@code code} names the field, or {@link #GONE}. */
public class Refused extends RuntimeException {

	/** The plan is unknown, removed or erased. */
	public static final String GONE = "gone";

	private final String code;

	public Refused(String code) {
		super("refused: " + code);
		this.code = code;
	}

	public String code() {
		return this.code;
	}

}
