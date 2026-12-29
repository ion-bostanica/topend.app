package app.topend.api.wearable.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * One recorded activity. It goes by its kind; it has no name and no place (R118).
 *
 * @param kind the watch's own word, such as {@code strength_training}
 * @param kcal the watch's energy, next to its resting part {@code restingKcal}
 * @param effectLabel the watch's own word for the training effect
 */
public record Activity(String id, String kind, Instant start, LocalDateTime localStart, Long seconds, Double meters,
		Integer kcal, Integer restingKcal, Integer averageHeartRate, Integer highestHeartRate, Double load,
		Double aerobicEffect, Double anaerobicEffect, String effectLabel) {

	/** The day it began on, where it began. */
	public LocalDate day() {
		return this.localStart.toLocalDate();
	}

	/** The energy without its resting part, which a day's target already counts; null without one (R119). */
	public Integer activeKcal() {
		if (this.kcal == null) {
			return null;
		}
		return this.restingKcal == null ? this.kcal : Math.max(0, this.kcal - this.restingKcal);
	}

}
