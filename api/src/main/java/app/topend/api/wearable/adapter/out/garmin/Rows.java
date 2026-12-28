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

	/** Carries no text of the answer. */
	static final class Unreadable extends RuntimeException {

		Unreadable() {
			super("unexpected shape");
		}

	}

	private Rows() {
	}

	/** The rows of a list, or of the one list inside an object. */
	static List<JsonNode> of(JsonNode answer) {
		JsonNode list = answer;
		if (answer.isObject()) {
			List<JsonNode> lists = answer.values().stream().filter(JsonNode::isArray).toList();
			if (lists.size() != 1) {
				throw new Unreadable();
			}
			list = lists.getFirst();
		}
		if (!list.isArray()) {
			throw new Unreadable();
		}
		List<JsonNode> rows = new ArrayList<>();
		for (JsonNode row : list) {
			if (!row.isObject()) {
				throw new Unreadable();
			}
			rows.add(row);
		}
		return rows;
	}

	static LocalDate date(JsonNode row, String field) {
		try {
			return LocalDate.parse(row.path(field).asString(""));
		}
		catch (DateTimeException ex) {
			throw new Unreadable();
		}
	}

	/** Milliseconds, or a date and time that Garmin gives in GMT; null when there is none. */
	static Instant instant(JsonNode value) {
		LocalDateTime time = dateTime(value);
		return time == null ? null : time.toInstant(ZoneOffset.UTC);
	}

	static LocalDateTime dateTime(JsonNode value) {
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
			throw new Unreadable();
		}
	}

	static Integer whole(JsonNode value) {
		return value.isNumber() ? Math.toIntExact(Math.round(value.asDouble())) : null;
	}

	static Long seconds(JsonNode value) {
		return value.isNumber() ? Math.round(value.asDouble()) : null;
	}

	static Double decimal(JsonNode value) {
		return value.isNumber() ? value.asDouble() : null;
	}

	static String word(JsonNode value) {
		return value.isString() ? value.asString() : null;
	}

}
