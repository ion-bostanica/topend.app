package app.topend.api.wearable.domain;

import java.time.LocalDate;
import java.util.Set;

/**
 * One calendar day of the watch with the night that ended on it. A value that is not there is null.
 *
 * @param napMin minutes of naps on the day, also when the night itself was not recorded
 */
public record WatchDay(LocalDate date, Night night, Integer napMin, Hrv hrv, BodyBattery bodyBattery,
		Integer restingHeartRate) {

	public static WatchDay empty(LocalDate date) {
		return new WatchDay(date, null, null, null, null, null);
	}

	/**
	 * This saved day after it was read again. Each kind goes by itself: one that failed keeps what is
	 * saved, one without a value clears it. A night that is no longer in the answer stays with its
	 * measures (R117).
	 */
	public WatchDay readAgain(WatchDay read, Set<WatchKind> failed) {
		boolean nightStays = this.night != null && read.night == null;
		return new WatchDay(this.date, nightStays ? this.night : read.night,
				newer(this.napMin, read.napMin, nightStays || failed.contains(WatchKind.sleep)),
				newer(this.hrv, read.hrv, nightStays || failed.contains(WatchKind.hrv)),
				newer(this.bodyBattery, read.bodyBattery, nightStays || failed.contains(WatchKind.bodyBattery)),
				newer(this.restingHeartRate, read.restingHeartRate,
						nightStays || failed.contains(WatchKind.restingHeartRate)));
	}

	private static <T> T newer(T saved, T read, boolean keep) {
		return read == null && keep ? saved : read;
	}

}
