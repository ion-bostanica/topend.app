package app.topend.api.dependency;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.dependency.domain.Runs;
import app.topend.api.dependency.domain.Runs.Run;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

/** The time without a use, its runs and milestones (R145, R146, R154). */
class RunsTest {

	private final World world = new World();

	/** Covers AE17. */
	@Test
	void fortyDaysOneUseAndTenDays() {
		this.world.create("t", World.stop("2026-11-10T12:00"));
		this.world.use("t", "u", "2026-12-20T12:00", null);

		Runs runs = this.world.runs("t");

		assertThat(runs.since()).isEqualTo(World.at("2026-12-20T12:00"));
		assertThat(Duration.between(runs.since(), this.world.now)).isEqualTo(Duration.ofDays(10));
		assertThat(runs.first()).isFalse();
		assertThat(runs.earlier())
			.containsExactly(new Run(World.at("2026-11-10T12:00"), World.at("2026-12-20T12:00"), 40));
		assertThat(runs.longest()).isEqualTo(40);
		assertThat(runs.span()).isEqualTo(51);
		assertThat(runs.clear()).isEqualTo(50);
	}

	@Test
	void aUseNowAnEarlierOneAChangedAndARemovedOneChangeEveryFigure() {
		this.world.create("t", World.stop("2026-11-30T12:00"));
		assertThat(this.world.runs("t").first()).isTrue();
		figures(30, 31, List.of());

		this.world.use("t", "now", "2026-12-30T12:00", null);
		figures(30, 30, List.of(30L));

		this.world.use("t", "earlier", "2026-12-10T12:00", null);
		figures(20, 29, List.of(20L, 10L));

		this.world.change("t", "changed", "earlier", "2026-12-05T12:00");
		figures(25, 29, List.of(25L, 5L));

		this.world.remove("t", "gone", "now");
		assertThat(this.world.runs("t").since()).isEqualTo(World.at("2026-12-05T12:00"));
		figures(25, 30, List.of(5L));
	}

	private void figures(long longest, long clear, List<Long> earlier) {
		Runs runs = this.world.runs("t");
		assertThat(runs.longest()).isEqualTo(longest);
		assertThat(runs.clear()).isEqualTo(clear);
		assertThat(runs.span()).isEqualTo(31);
		assertThat(runs.earlier()).extracting(Run::days).containsExactlyElementsOf(earlier);
	}

	/** Clocks went forward on 29 March 2026 and back on 25 October 2026. */
	@ParameterizedTest
	@CsvSource({ "2026-12-10T08:00", "2026-03-28T20:00", "2026-10-24T20:00" })
	void aDayIs24HoursAlsoOverTheChangeOfClocks(String start) {
		this.world.now = World.at(start);
		this.world.create("t", World.stop(start));

		this.world.pass(Duration.ofHours(23));
		assertThat(this.world.runs("t").longest()).isZero();
		assertThat(this.world.runs("t").passed()).isEmpty();

		this.world.pass(Duration.ofHours(1));
		assertThat(this.world.runs("t").longest()).isEqualTo(1);
		assertThat(this.world.runs("t").passed()).containsExactly(1);
	}

	@Test
	void aChangeOfTheZoneLeavesTheTimeElapsed() {
		this.world.create("t", World.stop("2026-12-01T12:00"));
		this.world.use("t", "u", "2026-12-20T23:30", null);
		Runs before = this.world.runs("t");

		this.world.zone = ZoneId.of("Pacific/Auckland");

		Runs after = this.world.runs("t");
		assertThat(after.since()).isEqualTo(before.since());
		assertThat(after.earlier()).isEqualTo(before.earlier());
		assertThat(after.longest()).isEqualTo(before.longest());
		assertThat(after.passed()).isEqualTo(before.passed());
	}

	@Test
	void twoUsesOnOneDayTakeOneDayAndAYoungTrackCountsItsOwnDays() {
		this.world.create("t", World.stop("2026-12-21T08:00"));
		this.world.use("t", "u1", "2026-12-25T09:00", null);
		this.world.use("t", "u2", "2026-12-25T21:00", null);

		assertThat(this.world.runs("t").span()).isEqualTo(10);
		assertThat(this.world.runs("t").clear()).isEqualTo(9);
	}

	@Test
	void theShareLooksAt90DaysAtMost() {
		this.world.create("t", World.stop("2026-01-01T08:00"));
		this.world.use("t", "before", "2026-10-01T12:00", null);
		assertThat(this.world.runs("t").clear()).isEqualTo(90);
		this.world.use("t", "within", "2026-10-02T00:00", null);

		assertThat(this.world.runs("t").span()).isEqualTo(90);
		assertThat(this.world.runs("t").clear()).isEqualTo(89);
	}

	@Test
	void theOwnMilestonesStandAmongTheFixedOnes() {
		this.world.create("t", World.stop("2026-12-16T12:00", 60.0, 14.0));

		assertThat(this.world.runs("t").passed()).containsExactly(1, 7, 14);
		assertThat(this.world.runs("t").next()).isEqualTo(30);

		this.world.pass(Duration.ofDays(16));
		assertThat(this.world.runs("t").next()).isEqualTo(60);
		this.world.pass(Duration.ofDays(400));
		assertThat(this.world.runs("t").passed()).containsExactly(1, 7, 14, 30, 60, 90, 365);
		assertThat(this.world.runs("t").next()).isNull();
	}

	@Test
	void anEndedTrackStopsCountingAndTheTimeUntilItStartsAgainStaysInTheRun() {
		this.world.create("t", World.stop("2026-12-01T12:00"));
		this.world.use("t", "u", "2026-12-10T12:00", null);
		this.world.pass(Duration.ofMinutes(1));
		Instant ended = this.world.now;
		this.world.service.end("t", "t-2", World.OWNER).block();
		this.world.pass(Duration.ofDays(20));

		assertThat(this.world.track("t").track().ended()).isEqualTo(ended);
		assertThat(this.world.runs("t").longest()).isEqualTo(20);

		this.world.service.resume("t", "t-3", World.OWNER).block();
		assertThat(this.world.track("t").track().ended()).isNull();
		assertThat(this.world.runs("t").longest()).isEqualTo(40);
		assertThat(this.world.runs("t").earlier()).extracting(Run::days).containsExactly(9L);
	}

}
