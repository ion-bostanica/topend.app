package app.topend.api.care.application;

import java.util.regex.Pattern;

import app.topend.api.care.domain.Refused;

/** The ids of records come from the device. */
final class DeviceIds {

	private static final Pattern ID = Pattern.compile("[A-Za-z0-9_-]{1,64}");

	private DeviceIds() {
	}

	static void check(String id, String code) {
		if (id == null || !ID.matcher(id).matches()) {
			throw new Refused(code);
		}
	}

	/** A record names the one before it, never itself. */
	static void check(String id, String after, String code) {
		check(id, code);
		if (after != null) {
			check(after, "after");
			if (after.equals(id)) {
				throw new Refused("after");
			}
		}
	}

}
