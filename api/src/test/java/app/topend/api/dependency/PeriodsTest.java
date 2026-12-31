package app.topend.api.dependency;

import java.time.Duration;
import java.time.LocalDate;
import java.util.stream.IntStream;

import app.topend.api.dependency.domain.Periods;
import app.topend.api.dependency.domain.Periods.Period;
import app.topend.api.dependency.domain.TrackDraft;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** The running period, the full ones before it and their averages (R147). */
class PeriodsTest {

	private final World world = new World();

	private void start(String local, TrackDraft draft) {
		this.world.now = World.at(local);
		this.world.create("t", draft);
	}

	private void version(String id, String local, TrackDraft draft) {
		this.world.now = World.at(local);
		this.world.service.change("t", id, draft, World.OWNER).block();
	}

	private Periods asOf(String local) {
		this.world.now = World.at(local);
		return this.world.periods("t");
	}

	@Test
	void perDay() {
		start("2026-12-01T00:00", World.cut(3, "day"));
		this.world.now = World.at("2026-12-12T18:00");
		IntStream.rangeClosed(1, 12)
			.forEach(day -> this.world.use("t", "u" + day, "2026-12-%02dT12:00".formatted(day), (double) day));
		this.world.use("t", "twice", "2026-12-12T13:00", 0.5);

		Periods periods = this.world.periods("t");

		LocalDate today = LocalDate.of(2026, 12, 12);
		assertThat(periods.now()).isEqualTo(new Period(today, today, 12.5, 3));
		assertThat(periods.past()).extracting(Period::sum).containsExactly(4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0);
		assertThat(periods.past().getFirst().from()).isEqualTo(LocalDate.of(2026, 12, 4));
		assertThat(periods.late()).isEqualTo(9.5);
		assertThat(periods.early()).isEqualTo(5.5);
	}

	/** 2 November 2026 is a Monday. */
	@Test
	void perWeekFromMondayToSunday() {
		start("2026-11-02T00:00", World.cut(6, "week"));
		this.world.now = World.at("2026-12-30T12:00");
		LocalDate monday = LocalDate.of(2026, 11, 2);
		for (int week = 0; week < 8; week++) {
			this.world.use("t", "mon" + week, monday.plusWeeks(week) + "T00:00", 1.0);
			this.world.use("t", "sun" + week, monday.plusWeeks(week).plusDays(6) + "T23:59", (double) week + 1);
		}
		this.world.use("t", "running", "2026-12-28T00:00", 2.0);

		Periods periods = this.world.periods("t");

		assertThat(periods.now()).isEqualTo(new Period(LocalDate.of(2026, 12, 28), LocalDate.of(2027, 1, 3), 2, 6));
		assertThat(periods.past()).extracting(Period::sum).containsExactly(2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0);
		assertThat(periods.past().getFirst()).isEqualTo(new Period(monday, LocalDate.of(2026, 11, 8), 2, 6));
		assertThat(periods.late()).isEqualTo(7.5);
		assertThat(periods.early()).isEqualTo(3.5);
	}

	@Test
	void theAveragesWaitForEnoughFullPeriods() {
		start("2026-12-01T00:00", World.cut(3, "day"));

		assertThat(asOf("2026-12-04T09:00").past()).hasSize(3);
		assertThat(this.world.periods("t").late()).isNull();
		assertThat(this.world.periods("t").early()).isNull();

		assertThat(asOf("2026-12-08T09:00").past()).hasSize(7);
		assertThat(this.world.periods("t").late()).isZero();
		assertThat(this.world.periods("t").early()).isNull();

		assertThat(asOf("2026-12-09T09:00").early()).isZero();
	}

	@Test
	void thePeriodATrackBeginsInIsNoFullOne() {
		start("2026-12-02T10:00", World.cut(6, "week"));

		assertThat(asOf("2026-12-06T09:00").now().from()).isEqualTo(LocalDate.of(2026, 11, 30));
		assertThat(asOf("2026-12-08T09:00").past()).isEmpty();
		assertThat(asOf("2026-12-15T09:00").past()).extracting(Period::from).containsExactly(LocalDate.of(2026, 12, 7));
	}

	@Test
	void aNewMaximumCountsFromThePeriodItIsMadeInAndEarlierOnesKeepTheirs() {
		start("2026-12-07T00:00", World.cut(6, "week"));
		version("t-2", "2026-12-23T10:00", World.cut(4, "week"));

		assertThat(this.world.periods("t").now().max()).isEqualTo(4);
		assertThat(asOf("2026-12-30T12:00").past()).extracting(Period::max).containsExactly(6.0, 6.0, 4.0);
	}

	@Test
	void anotherLengthStartsNewPeriods() {
		start("2026-10-05T00:00", World.cut(1, "day"));
		this.world.now = World.at("2026-12-02T10:00");
		this.world.use("t", "u1", "2026-11-25T12:00", 5.0);
		this.world.use("t", "u2", "2026-11-30T12:00", 2.0);
		assertThat(this.world.periods("t").early()).isNotNull();
		version("t-2", "2026-12-02T10:00", World.cut(6, "week"));

		Periods changed = this.world.periods("t");
		assertThat(changed.now()).isEqualTo(new Period(LocalDate.of(2026, 11, 30), LocalDate.of(2026, 12, 6), 2, 6));
		assertThat(changed.past()).isEmpty();
		assertThat(changed.late()).isNull();
		assertThat(changed.early()).isNull();

		assertThat(asOf("2026-12-28T10:00").past()).hasSize(4);
		assertThat(this.world.periods("t").late()).isEqualTo(0.5);
		assertThat(this.world.periods("t").early()).isNull();
	}

	@Test
	void aUseWithoutAnAmountCountsAsOneAndSumsAreExact() {
		start("2026-12-01T00:00", new TrackDraft("cut", "Alcohol", null, null, null, 3.0, "day"));
		this.world.pass(Duration.ofHours(12));
		this.world.use("t", "u1", "2026-12-01T09:00", null);
		this.world.use("t", "u2", "2026-12-01T09:00", null);
		assertThat(this.world.periods("t").now().sum()).isEqualTo(2);

		this.world.service.change("t", "t-2", World.cut(3, "day"), World.OWNER).block();
		this.world.use("t", "u3", "2026-12-01T10:00", 0.1);
		this.world.use("t", "u4", "2026-12-01T10:00", 0.2);
		assertThat(this.world.periods("t").now().sum()).isEqualTo(2.3);
	}

	@Test
	void anEndedReductionStandsAtItsLastPeriod() {
		start("2026-12-01T00:00", World.cut(3, "day"));
		this.world.now = World.at("2026-12-05T10:00");
		this.world.service.end("t", "t-2", World.OWNER).block();

		assertThat(asOf("2026-12-30T10:00").now().from()).isEqualTo(LocalDate.of(2026, 12, 5));
		assertThat(this.world.periods("t").past()).hasSize(4);
	}

}
