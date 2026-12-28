package app.topend.api.wearable.domain;

import java.time.Instant;

/** One night (R37). A value the watch did not give is null. */
public record Night(Instant start, Instant end, Integer deepMin, Integer lightMin, Integer remMin, Integer awakeMin,
		Integer unmeasuredMin, Integer score) {

	/** Rounds the parts together, so that their minutes still add up to the night. */
	public static Night ofSeconds(Instant start, Instant end, Long deep, Long light, Long rem, Long awake,
			Long unmeasured, Integer score) {
		Long[] seconds = { deep, light, rem, awake, unmeasured };
		Integer[] minutes = new Integer[seconds.length];
		long passed = 0;
		for (int part = 0; part < seconds.length; part++) {
			if (seconds[part] != null) {
				long before = wholeMinutes(passed);
				passed += seconds[part];
				minutes[part] = Math.toIntExact(wholeMinutes(passed) - before);
			}
		}
		return new Night(start, end, minutes[0], minutes[1], minutes[2], minutes[3], minutes[4], score);
	}

	private static long wholeMinutes(long seconds) {
		return Math.floorDiv(seconds + 30, 60L);
	}

}
