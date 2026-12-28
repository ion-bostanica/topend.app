package app.topend.api.wearable.domain;

import java.time.Duration;
import java.time.Instant;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class NightTest {

	private static final Instant START = Instant.parse("2026-12-20T22:30:00Z");

	@Test
	void theMinutesAddUpToTheNightWithinAMinute() {
		for (long odd = 0; odd < 60; odd++) {
			long[] parts = { 4800 + odd, 15000 + odd, 5400 + odd, 1200 + odd, 60 + odd };
			long seconds = parts[0] + parts[1] + parts[2] + parts[3] + parts[4];

			Night night = Night.ofSeconds(START, START.plusSeconds(seconds), parts[0], parts[1], parts[2], parts[3],
					parts[4], 80);

			int minutes = night.deepMin() + night.lightMin() + night.remMin() + night.awakeMin()
					+ night.unmeasuredMin();
			assertThat(Math.abs(minutes * 60L - Duration.between(night.start(), night.end()).toSeconds()))
				.isLessThan(60);
			assertThat(Math.abs(night.deepMin() * 60L - parts[0])).isLessThan(60);
			assertThat(Math.abs(night.unmeasuredMin() * 60L - parts[4])).isLessThan(60);
		}
	}

	@Test
	void aPartThatIsNotThereStaysUnknownAndIsNotZero() {
		Night night = Night.ofSeconds(START, START.plusSeconds(3600), 1800L, 1800L, null, 0L, null, null);

		assertThat(night).isEqualTo(new Night(START, START.plusSeconds(3600), 30, 30, null, 0, null, null));
	}

}
