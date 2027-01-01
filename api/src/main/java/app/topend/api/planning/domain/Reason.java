package app.topend.api.planning.domain;

/** The length of a reason, of a session (R161) and of a day plan that differs (R180). */
public final class Reason {

	public static final int LONGEST = 160;

	private Reason() {
	}

	/** The reason in at most 160 characters; a longer one ends after the last word that fits. */
	public static String cut(String reason) {
		String text = reason.strip();
		if (text.length() <= LONGEST) {
			return text;
		}
		int end = LONGEST;
		while (end > 0 && !Character.isWhitespace(text.charAt(end))) {
			end--;
		}
		if (end == 0) {
			end = Character.isHighSurrogate(text.charAt(LONGEST - 1)) ? LONGEST - 1 : LONGEST;
		}
		return text.substring(0, end).strip();
	}

}
