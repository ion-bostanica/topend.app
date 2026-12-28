package app.topend.api.wearable.domain;

/** The owner's key. It prints as {@code [key]}, so no log line or message can show it. */
public final class WatchKey {

	private final String value;

	public WatchKey(String entered) {
		this.value = entered == null ? "" : entered.strip();
	}

	/** Whether it can be a key at all: visible ASCII characters only. */
	public boolean wellFormed() {
		return !this.value.isEmpty() && this.value.chars().allMatch(each -> each > ' ' && each < 0x7f);
	}

	public String value() {
		return this.value;
	}

	@Override
	public boolean equals(Object other) {
		return other instanceof WatchKey key && key.value.equals(this.value);
	}

	@Override
	public int hashCode() {
		return this.value.hashCode();
	}

	@Override
	public String toString() {
		return "[key]";
	}

}
