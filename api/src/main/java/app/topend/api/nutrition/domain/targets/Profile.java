package app.topend.api.nutrition.domain.targets;

import java.time.Instant;
import java.time.LocalDate;
import java.time.Period;
import java.time.ZoneId;

/**
 * The body the targets are computed from, asked at first sign-in (R84). Each save is a new
 * version; {@code weightDate} is the local date the weight was taken (R80).
 */
public record Profile(String id, double heightCm, LocalDate birthDate, Sex sex, double weightKg,
		LocalDate weightDate, String zone, String author, Instant savedAt) {

	public enum Sex {

		male, female

	}

	public ZoneId zoneId() {
		return ZoneId.of(this.zone);
	}

	public int ageOn(LocalDate date) {
		return Period.between(this.birthDate, date).getYears();
	}

}
