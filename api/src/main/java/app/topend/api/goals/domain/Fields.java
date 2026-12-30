package app.topend.api.goals.domain;

import java.time.LocalDate;

import app.topend.api.device.Refused;

/** The checks the fields of the forms share; each refuses with the code of its field. */
final class Fields {

	private static final int FIRST_YEAR = 1900;

	private static final int LAST_YEAR = 9999;

	private Fields() {
	}

	static String optional(String text, int longest, String code) {
		if (text == null || text.isBlank()) {
			return null;
		}
		if (text.strip().length() > longest) {
			throw new Refused(code);
		}
		return text.strip();
	}

	static String required(String text, int longest, String code) {
		String checked = optional(text, longest, code);
		if (checked == null) {
			throw new Refused(code);
		}
		return checked;
	}

	static LocalDate date(LocalDate date, String code) {
		if (date == null || date.getYear() < FIRST_YEAR || date.getYear() > LAST_YEAR) {
			throw new Refused(code);
		}
		return date;
	}

	static Integer whole(Double number, int least, int most, String code) {
		if (number == null || !(number >= least && number <= most) || number != Math.rint(number)) {
			throw new Refused(code);
		}
		return number.intValue();
	}

	static <E extends Enum<E>> E oneOf(E[] values, String name, String code) {
		for (E value : values) {
			if (value.name().equals(name)) {
				return value;
			}
		}
		throw new Refused(code);
	}

}
