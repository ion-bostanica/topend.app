package app.topend.api.planning.application.port.in;

import java.time.LocalTime;
import java.util.Arrays;
import java.util.regex.Pattern;

import app.topend.api.device.Refused;

/** Reads single values the device sent. */
final class Sent {

	private static final Pattern TIME = Pattern.compile("([01][0-9]|2[0-3]):[0-5][0-9]");

	private Sent() {
	}

	static LocalTime time(String time, String code) {
		if (time == null || !TIME.matcher(time).matches()) {
			throw new Refused(code);
		}
		return LocalTime.parse(time);
	}

	static <E extends Enum<E>> E oneOf(E[] values, String name, String code) {
		return Arrays.stream(values)
			.filter(value -> value.name().equals(name))
			.findFirst()
			.orElseThrow(() -> new Refused(code));
	}

}
