package app.topend.api.device;

/** What the owner sent cannot be saved; {@code code} names the field, or {@link #GONE}. */
public class Refused extends RuntimeException {

	/** What the entry is about is unknown, removed or erased. */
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
