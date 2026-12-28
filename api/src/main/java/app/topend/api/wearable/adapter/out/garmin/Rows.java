package app.topend.api.wearable.adapter.out.garmin;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

import tools.jackson.databind.JsonNode;

/**
 * Reads named fields only (R118). A missing value is null; a shape that cannot be placed is
 * {@link Unreadable}, so that it never passes for "Garmin has no data".
 */
final class Rows {

	/** Carries the name of the field that did not fit, or the structure around it, and never a value. */
	static final class Unreadable extends RuntimeException {

		private final String field;

		Unreadable(String field) {
			super("unexpected shape: " + field);
			this.field = field;
		}

		String field() {
			return this.field;
		}

	}

	/** The one list that Garmin puts inside an object; null there is no data for any day. */
	private static final String WRAPPED = "hrvSummaries";

	private Rows() {
	}

	/**
	 * The rows of a list, or of the one list inside an object. A row that is null stays in, as a day without
	 * data.
	 */
	static List<JsonNode> of(JsonNode answer) {
		JsonNode list = answer;
		if (answer.isObject()) {
			List<JsonNode> lists = answer.values().stream().filter(JsonNode::isArray).toList();
			if (lists.isEmpty() && answer.path(WRAPPED).isNull()) {
				return List.of();
			}
			if (lists.size() != 1) {
				throw new Unreadable("the list");
			}
			list = lists.getFirst();
		}
		if (!list.isArray()) {
			throw new Unreadable("the list");
		}
		List<JsonNode> rows = new ArrayList<>();
		for (JsonNode row : list) {
			if (!row.isObject() && !row.isNull()) {
				throw new Unreadable("a row of the list");
			}
			rows.add(row);
		}
		return rows;
	}

	/** @param carriesMeasure whether the row holds anything that needs its date; null is a day without data */
	static LocalDate date(JsonNode row, String field, boolean carriesMeasure) {
		JsonNode value = row.path(field);
		if (!carriesMeasure && (value.isMissingNode() || value.isNull())) {
			return null;
		}
		try {
			return LocalDate.parse(value.asString(""));
		}
		catch (DateTimeException ex) {
			throw new Unreadable(field);
		}
	}

	/** Milliseconds, or a date and time that Garmin gives in GMT; null when there is none. */
	static Instant instant(JsonNode row, String field) {
		return toInstant(row.path(field), field);
	}

	static Instant toInstant(JsonNode value, String field) {
		LocalDateTime time = toDateTime(value, field);
		return time == null ? null : time.toInstant(ZoneOffset.UTC);
	}

	static LocalDateTime dateTime(JsonNode row, String field) {
		return toDateTime(row.path(field), field);
	}

	private static LocalDateTime toDateTime(JsonNode value, String field) {
		if (value.isMissingNode() || value.isNull()) {
			return null;
		}
		try {
			if (value.isNumber()) {
				return LocalDateTime.ofInstant(Instant.ofEpochMilli(value.asLong()), ZoneOffset.UTC);
			}
			String text = value.asString("").replace(' ', 'T');
			return text.endsWith("Z") ? OffsetDateTime.parse(text).toLocalDateTime() : LocalDateTime.parse(text);
		}
		catch (DateTimeException ex) {
			throw new Unreadable(field);
		}
	}

	/** @param field may name a field inside another one, as in {@code baseline.balancedLow} */
	static Integer whole(JsonNode row, String field) {
		JsonNode value = row;
		for (String name : field.split("\\.")) {
			value = value.path(name);
		}
		return toWhole(value, field);
	}

	static Integer toWhole(JsonNode value, String field) {
		if (!value.isNumber()) {
			return null;
		}
		long rounded = Math.round(value.asDouble());
		if (rounded != (int) rounded) {
			throw new Unreadable(field);
		}
		return (int) rounded;
	}

	static Long seconds(JsonNode row, String field) {
		Integer seconds = whole(row, field);
		return seconds == null ? null : seconds.longValue();
	}

	static Double decimal(JsonNode value) {
		return value.isNumber() ? value.asDouble() : null;
	}

	static String word(JsonNode value) {
		return value.isString() ? value.asString() : null;
	}

}
