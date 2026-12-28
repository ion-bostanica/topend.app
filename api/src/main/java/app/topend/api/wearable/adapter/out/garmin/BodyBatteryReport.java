package app.topend.api.wearable.adapter.out.garmin;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import app.topend.api.wearable.domain.BodyBattery;
import tools.jackson.databind.JsonNode;

/**
 * The readings of one day's report. Garmin names the columns of its rows in a list of descriptors, and
 * does not always send that list; then the rows themselves must show without doubt which column is which.
 */
final class BodyBatteryReport {

	private static final String VALUES = "bodyBatteryValuesArray";

	private static final String DESCRIPTORS = "bodyBatteryValueDescriptorDTOList";

	private static final String KEY = "bodyBatteryValueDescriptorKey";

	private static final String INDEX = "bodyBatteryValueDescriptorIndex";

	private static final String TIME = "timestamp";

	private static final String STATUS = "bodyBatteryStatus";

	private static final String LEVEL = "bodyBatteryLevel";

	private static final String VERSION = "bodyBatteryVersion";

	/** The orders of columns that are recognised without descriptors; the time comes first in each. */
	private static final List<List<String>> KNOWN = List.of(List.of(TIME, LEVEL),
			List.of(TIME, STATUS, LEVEL, VERSION));

	/** A smaller number is not taken for a time in milliseconds. */
	private static final Instant EARLIEST = Instant.parse("2000-01-01T00:00:00Z");

	private static final Pattern NAME = Pattern.compile("[A-Za-z]{1,40}");

	private static final int DESCRIBED = 8;

	private BodyBatteryReport() {
	}

	static List<BodyBattery.Reading> readings(JsonNode report) {
		JsonNode rows = report.path(VALUES);
		if (rows.isMissingNode() || rows.isNull()) {
			return List.of();
		}
		if (!rows.isArray()) {
			throw new Rows.Unreadable(VALUES);
		}
		if (rows.valueStream().allMatch(BodyBatteryReport::withoutReading)) {
			return List.of();
		}
		Integer time = position(report, TIME);
		Integer level = position(report, LEVEL);
		if (time == null || level == null) {
			List<String> columns = recognised(report);
			time = columns.indexOf(TIME);
			level = columns.indexOf(LEVEL);
		}
		List<BodyBattery.Reading> readings = new ArrayList<>();
		for (JsonNode row : rows) {
			Instant at = Rows.toInstant(row.path(time), VALUES);
			Integer reading = Rows.toWhole(row.path(level), VALUES);
			if (at != null && reading != null && reading >= 0 && reading <= 100) {
				readings.add(new BodyBattery.Reading(at, reading));
			}
		}
		return readings;
	}

	/** Null, empty, or nothing but nulls beside at most one time. */
	private static boolean withoutReading(JsonNode row) {
		if (!row.isArray()) {
			return row.isNull();
		}
		List<JsonNode> given = row.valueStream().filter(value -> !value.isNull()).toList();
		return given.isEmpty() || given.size() == 1 && time(given.getFirst()) != null;
	}

	/** Null when the descriptors do not name the column. */
	private static Integer position(JsonNode report, String key) {
		for (JsonNode descriptor : report.path(DESCRIPTORS)) {
			if (key.equals(Rows.word(descriptor.path(KEY)))) {
				Integer index = Rows.whole(descriptor, INDEX);
				if (index != null) {
					return index;
				}
			}
		}
		return null;
	}

	private static List<String> recognised(JsonNode report) {
		LocalDate date = date(report);
		if (date != null) {
			for (List<String> columns : KNOWN) {
				if (agree(report.path(DESCRIPTORS), columns)
						&& report.path(VALUES).valueStream().allMatch(row -> fits(row, columns, date))) {
					return columns;
				}
			}
		}
		throw new Rows.Unreadable(DESCRIPTORS + " (" + structure(report, date) + ")");
	}

	/** Descriptors that name some columns must not name them otherwise. */
	private static boolean agree(JsonNode descriptors, List<String> columns) {
		for (JsonNode descriptor : descriptors) {
			String key = Rows.word(descriptor.path(KEY));
			Integer index = Rows.whole(descriptor, INDEX);
			if (key != null && index != null && columns.indexOf(key) != index) {
				return false;
			}
		}
		return true;
	}

	private static boolean fits(JsonNode row, List<String> columns, LocalDate date) {
		if (row.isNull() || row.isArray() && row.valueStream().allMatch(JsonNode::isNull)) {
			return true;
		}
		if (!row.isArray() || row.size() != columns.size()) {
			return false;
		}
		Instant at = time(row.path(0));
		if (at == null || at.isBefore(startOf(date.minusDays(1))) || !at.isBefore(startOf(date.plusDays(2)))) {
			return false;
		}
		if (withoutReading(row)) {
			return true;
		}
		for (int each = 1; each < columns.size(); each++) {
			JsonNode value = row.path(each);
			boolean fits = switch (columns.get(each)) {
				case STATUS -> value.isString();
				case LEVEL -> value.isNull() || value.isNumber() && value.asDouble() >= 0 && value.asDouble() <= 100;
				default -> value.isNumber();
			};
			if (!fits) {
				return false;
			}
		}
		return true;
	}

	private static Instant startOf(LocalDate date) {
		return date.atStartOfDay().toInstant(ZoneOffset.UTC);
	}

	/** Null when the value is no time. */
	private static Instant time(JsonNode value) {
		if (!value.isString() && !(value.isIntegralNumber() && value.canConvertToLong())) {
			return null;
		}
		try {
			Instant at = Rows.toInstant(value, VALUES);
			return at.isBefore(EARLIEST) ? null : at;
		}
		catch (Rows.Unreadable ex) {
			return null;
		}
	}

	private static LocalDate date(JsonNode report) {
		try {
			return Rows.date(report, "date", false);
		}
		catch (Rows.Unreadable ex) {
			return null;
		}
	}

	/** For the log: names, counts and kinds, never a value. */
	private static String structure(JsonNode report, LocalDate date) {
		List<String> parts = new ArrayList<>();
		parts.add("descriptors" + descriptors(report.path(DESCRIPTORS)));
		if (date == null) {
			parts.add("no date");
		}
		List<JsonNode> given = report.path(VALUES).valueStream().filter(row -> !row.isNull()).toList();
		List<JsonNode> rows = given.stream().filter(row -> row.isArray() && !row.isEmpty()).toList();
		if (!rows.isEmpty()) {
			parts.add(columns(rows));
		}
		if (given.stream().anyMatch(row -> !row.isArray())) {
			parts.add("rows that are no list");
		}
		return String.join(", ", parts);
	}

	private static String descriptors(JsonNode descriptors) {
		if (descriptors.isMissingNode()) {
			return " missing";
		}
		if (descriptors.isNull()) {
			return " null";
		}
		if (!descriptors.isArray()) {
			return " other";
		}
		if (descriptors.isEmpty()) {
			return " empty";
		}
		return descriptors.valueStream().limit(DESCRIBED).map(descriptor -> {
			String key = Rows.word(descriptor.path(KEY));
			return (key != null && NAME.matcher(key).matches() ? key : "?")
					+ (descriptor.path(INDEX).isNumber() ? "" : " without index");
		}).collect(Collectors.joining(", ", ": ", ""));
	}

	private static String columns(List<JsonNode> rows) {
		int fewest = rows.stream().mapToInt(JsonNode::size).min().orElseThrow();
		int most = rows.stream().mapToInt(JsonNode::size).max().orElseThrow();
		List<String> kinds = new ArrayList<>();
		for (int column = 0; column < Math.min(most, DESCRIBED); column++) {
			int each = column;
			kinds.add(rows.stream()
				.filter(row -> each < row.size())
				.map(row -> kind(row.path(each)))
				.collect(Collectors.toCollection(TreeSet::new))
				.stream()
				.collect(Collectors.joining("/")));
		}
		return (fewest == most ? "" : fewest + " to ") + most + (most == 1 ? " column: " : " columns: ")
				+ String.join(", ", kinds);
	}

	private static String kind(JsonNode value) {
		return value.isNull() ? "null" : value.isNumber() ? "number" : value.isString() ? "text" : "other";
	}

}
