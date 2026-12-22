package app.topend.api.nutrition.domain.targets;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class FastingWindowTest {

	static final ZoneId LONDON = ZoneId.of("Europe/London");

	static final LocalDate SUNDAY = LocalDate.of(2026, 12, 20);

	@Test
	void ae4SundayEveningFor36HoursCoversMondayWholly() {
		FastingWindow window = new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36);

		assertThat(window.covers(SUNDAY, LONDON)).isFalse();
		assertThat(window.covers(SUNDAY.plusDays(1), LONDON)).isTrue();
		assertThat(window.covers(SUNDAY.plusDays(2), LONDON)).isFalse();
		assertThat(window.covers(SUNDAY.plusDays(8), LONDON)).isTrue();
	}

	@Test
	void sundayEveningFor24HoursCoversNoWholeDay() {
		FastingWindow window = new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 24);

		for (int day = 0; day < 7; day++) {
			assertThat(window.covers(SUNDAY.plusDays(day), LONDON)).isFalse();
		}
	}

	@Test
	void coverageIsCheckedInTheProfilesZone() {
		FastingWindow window = new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36);

		assertThat(window.covers(SUNDAY.plusDays(1), ZoneId.of("Asia/Tokyo"))).isTrue();
		assertThat(window.covers(SUNDAY.plusDays(1), ZoneId.of("America/New_York"))).isTrue();
	}

	@Test
	void aWindowAcrossTheSpringClockChangeCoversTheShortDay() {
		LocalDate shortSunday = LocalDate.of(2026, 3, 29);
		FastingWindow window = new FastingWindow(DayOfWeek.SATURDAY, LocalTime.of(20, 0), 27);

		assertThat(window.covers(shortSunday, LONDON)).isTrue();
		assertThat(window.covers(shortSunday.plusWeeks(1), LONDON)).isFalse();
		assertThat(window.covers(shortSunday, ZoneId.of("UTC"))).isFalse();
	}

	@Test
	void aWindowAcrossTheAutumnClockChangeMustCoverTheLongDay() {
		LocalDate longSunday = LocalDate.of(2026, 10, 25);

		assertThat(new FastingWindow(DayOfWeek.SATURDAY, LocalTime.of(20, 0), 28).covers(longSunday, LONDON))
			.isFalse();
		assertThat(new FastingWindow(DayOfWeek.SATURDAY, LocalTime.of(20, 0), 29).covers(longSunday, LONDON))
			.isTrue();
	}

	@Test
	void aWindowOfAWholeWeekCoversEveryDay() {
		FastingWindow week = new FastingWindow(DayOfWeek.MONDAY, LocalTime.MIDNIGHT, FastingWindow.MAX_HOURS);

		for (int day = 0; day < 7; day++) {
			assertThat(week.covers(SUNDAY.plusDays(day), ZoneId.of("UTC"))).isTrue();
		}
	}

	@Test
	void lengthMustBeOneHourToOneWeek() {
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new FastingWindow(DayOfWeek.SUNDAY, LocalTime.NOON, 0));
		assertThatIllegalArgumentException()
			.isThrownBy(() -> new FastingWindow(DayOfWeek.SUNDAY, LocalTime.NOON, FastingWindow.MAX_HOURS + 1));
	}

}
