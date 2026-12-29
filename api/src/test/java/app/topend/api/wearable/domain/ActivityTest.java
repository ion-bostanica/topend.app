package app.topend.api.wearable.domain;

import java.time.Instant;
import java.time.LocalDateTime;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class ActivityTest {

	@ParameterizedTest
	@CsvSource({ "300, 40, 260", "300, , 300", "30, 40, 0", ", 40, ", ", , " })
	void theEnergyIsWithoutItsRestingPartAndNeverBelowZero(Integer kcal, Integer resting, Integer active) {
		Activity activity = new Activity("1", "running", Instant.parse("2026-12-28T08:00:00Z"),
				LocalDateTime.of(2026, 12, 28, 9, 0), 60L, null, kcal, resting, null, null, null, null, null, null);

		assertThat(activity.activeKcal()).isEqualTo(active);
	}

}
