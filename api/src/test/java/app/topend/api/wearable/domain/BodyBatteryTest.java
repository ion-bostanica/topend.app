package app.topend.api.wearable.domain;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import app.topend.api.wearable.domain.BodyBattery.Reading;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class BodyBatteryTest {

	private static final Instant START = Instant.parse("2026-12-20T22:30:00Z");

	private static final Instant END = Instant.parse("2026-12-21T06:10:00Z");

	private static final Night NIGHT = new Night(START, END, null, null, null, null, null, null);

	@Test
	void theNearestReadingCounts() {
		assertThat(BodyBattery.of(NIGHT, List.of(at(START, -20, 30), at(START, 5, 28), at(END, 9, 80), at(END, -8, 79))))
			.isEqualTo(new BodyBattery(28, 79));
	}

	@Test
	void aReading31MinutesAwayIsNone() {
		assertThat(BodyBattery.of(NIGHT, List.of(at(START, -31, 30), at(END, 30, 80))))
			.isEqualTo(new BodyBattery(null, 80));
		assertThat(BodyBattery.of(NIGHT, List.of(at(START, -31, 30), at(END, 31, 80)))).isNull();
		assertThat(BodyBattery.of(NIGHT, List.of())).isNull();
	}

	private static Reading at(Instant moment, int minutes, int level) {
		return new Reading(moment.plus(Duration.ofMinutes(minutes)), level);
	}

}
