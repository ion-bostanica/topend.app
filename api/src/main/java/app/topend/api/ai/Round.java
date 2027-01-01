package app.topend.api.ai;

/** The time and the tokens of one model round, as the log prints them. */
public record Round(long millis, long tokens) {

	@Override
	public String toString() {
		return this.millis + " ms " + this.tokens + " tokens";
	}

}
