package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import app.topend.api.goals.domain.Standing.State;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;
import static org.assertj.core.api.Assertions.within;

class GoalTest {

	private static final LocalDate START = LocalDate.of(2026, 9, 7);

	/** 84 kg to 78 kg in twelve weeks: a margin of 0.6 kg. */
	private static final Line DOWN = new Line(START, 84, 78, START.plusWeeks(12), null);

	private static final Line UP = new Line(START, 78, 84, START.plusWeeks(12), null);

	@Test
	void oneKiloBehindAMarginOfSixHundredGramsIsAtRisk() {
		Standing standing = weight(DOWN).judge(along(DOWN, 1.0), START.plusWeeks(6), null);

		assertThat(standing.state()).isEqualTo(State.atRisk);
		assertThat(standing.margin()).isEqualTo(0.6, within(1e-9));
		assertThat(standing.gap()).isEqualTo(-1.0, within(1e-9));
		assertThat(standing.now() - standing.line()).isEqualTo(1.0, within(1e-9));
		assertThat(standing.days()).hasSize(14).endsWith(START.plusWeeks(6));
	}

	@ParameterizedTest
	@CsvSource({ "0, onTrack", "0.6, onTrack", "0.61, atRisk", "1.2, atRisk", "1.21, offTrack", "-0.6, onTrack",
			"-0.61, ahead" })
	void theLimitsAreTheSameDownAndUp(double behind, State state) {
		LocalDate today = START.plusWeeks(6);

		assertThat(weight(DOWN).judge(along(DOWN, behind), today, null).state()).isEqualTo(state);
		assertThat(weight(UP).judge(along(UP, -behind), today, null).state()).isEqualTo(state);
	}

	@Test
	void theMarginIsNeverUnderTheSmallestUsefulStep() {
		assertThat(new Line(START, 84, 82, START.plusWeeks(12), null).margin(Measure.weight)).isEqualTo(0.5);
		assertThat(new Line(START, 84, 82, START.plusWeeks(12), null).margin(Measure.typed)).isEqualTo(0.2,
				within(1e-9));
	}

	@Test
	void onlyDaysWithAValueCountAlsoForTheLine() {
		LocalDate today = START.plusWeeks(6);
		List<LocalDate> days = List.of(today.minusDays(13), today.minusDays(12), today.minusDays(11));

		Standing standing = weight(DOWN).judge(on(days, DOWN::on), today, null);

		assertThat(standing.state()).isEqualTo(State.onTrack);
		assertThat(standing.line()).isEqualTo(DOWN.on(today.minusDays(12)), within(1e-9));
	}

	@ParameterizedTest
	@CsvSource({ "27, 0, offTrack", "28, 0, stalled", "28, 0.49, stalled", "28, 0.5, offTrack" })
	void aGoalStallsFrom28DaysWhenItMovedUnderAQuarterOfWhatWasAsked(int age, double moved, State state) {
		Line line = new Line(START, 84, 78, START.plusDays(84), null);
		LocalDate today = START.plusDays(age);
		LocalDate changed = today.minusDays(13);
		Series series = on(START.minusDays(20).datesUntil(today.plusDays(1)).toList(),
				day -> day.isBefore(changed) ? 86.0 : 86.0 - moved);

		assertThat(weight(line).judge(series, today, null).state()).isEqualTo(state);
	}

	@ParameterizedTest
	@CsvSource({ "0, onTrack", "20, onTrack", "21, atRisk", "40, atRisk", "41, offTrack" })
	void aKeptNumberIsJudgedOnBothSidesAndNeitherAheadNorStalled(double away, State state) {
		Goal goal = new Goal(Measure.sleep, List.of(new Line(START, 440, 450, START.plusDays(130), 20.0)));
		LocalDate today = START.plusDays(60);

		for (double value : new double[] { 450 + away, 450 - away }) {
			assertThat(goal.judge(flat(value, today, 60), today, null).state()).isEqualTo(state);
		}
	}

	@ParameterizedTest
	@CsvSource({ "weight, 2, notEnoughData", "weight, 3, offTrack", "sleep, 6, notEnoughData", "sleep, 7, offTrack",
			"trainingMinutes, 6, notEnoughData", "trainingMinutes, 7, offTrack" })
	void tooFewDaysOfTheLastFourteenSayNothing(Measure measure, int days, State state) {
		LocalDate today = START.plusDays(20);
		Goal goal = new Goal(measure, List.of(new Line(START, 1000, 5000, START.plusDays(30), null)));

		assertThat(goal.judge(flat(1, today.minusDays(1), days), today, null).state()).isEqualTo(state);
	}

	@Test
	void aTypedNumberCountsFor30DaysAgainstTheLineOnItsOwnDate() {
		Line line = new Line(START, 80, 95, START.plusDays(150), null);
		Goal goal = new Goal(Measure.typed, List.of(line));
		LocalDate entry = START.plusDays(50);
		Series series = Series.of(Map.of(START.plusDays(10), 60.0, entry, 85.0));

		Standing fresh = goal.judge(series, entry.plusDays(30), null);

		assertThat(fresh.state()).isEqualTo(State.onTrack);
		assertThat(fresh.line()).isEqualTo(85, within(1e-9));
		assertThat(fresh.days()).containsExactly(entry);
		assertThat(goal.judge(series, entry.plusDays(31), null).state()).isEqualTo(State.notEnoughData);
	}

	@Test
	void aTypedNumberNeverStalls() {
		Goal goal = new Goal(Measure.typed, List.of(new Line(START, 80, 95, START.plusDays(100), null)));
		LocalDate today = START.plusDays(60);

		assertThat(goal.judge(flat(80, today, 80), today, null).state()).isEqualTo(State.offTrack);
	}

	@Test
	void withoutAnyValueThereIsNoAverage() {
		Standing standing = weight(DOWN).judge(Series.of(Map.of()), START, null);

		assertThat(standing.state()).isEqualTo(State.notEnoughData);
		assertThat(standing.now()).isNull();
		assertThat(Goal.current(Measure.weight, Series.of(Map.of()), START)).isEmpty();
	}

	@Test
	void aChangedTargetStartsANewLineAtTheCurrentAverageAndKeepsTheEarlierOne() {
		LocalDate day = START.plusWeeks(6);
		Series series = along(DOWN, 1.0);
		double current = Goal.current(Measure.weight, series, day).orElseThrow();

		Goal goal = weight(DOWN).changed(day, current, 80, day.plusWeeks(8), null);

		assertThat(current).isEqualTo(weight(DOWN).judge(series, day, null).now());
		assertThat(goal.lineOn(day)).isEqualTo(new Line(day, current, 80, day.plusWeeks(8), null));
		assertThat(goal.lineOn(day).on(day)).isEqualTo(current);
		assertThat(goal.lineOn(day.minusDays(1))).isEqualTo(DOWN);
		assertThat(goal.judge(series, day, null).state()).isEqualTo(State.onTrack);
		assertThat(goal.judge(series, day.minusDays(1), null).state()).isEqualTo(State.atRisk);
	}

	@Test
	void aTargetReachedBeforeTheDeadlineSaysSo() {
		LocalDate today = START.plusWeeks(6);

		assertThat(weight(DOWN).judge(flat(78, today, 14), today, null).state()).isEqualTo(State.reachedEarly);
		assertThat(weight(DOWN).judge(flat(78, DOWN.end(), 14), DOWN.end(), null).state())
			.isEqualTo(State.reachedEarly);
	}

	@Test
	void aWeightExactlyOnTheLineIsReachedAfterTheDeadlineAlthoughItsAverageIsAboveTheTarget() {
		Standing standing = weight(DOWN).judge(along(DOWN, 0), DOWN.end().plusDays(1), null);

		assertThat(standing.now()).isGreaterThan(78.4);
		assertThat(standing.state()).isEqualTo(State.reached);
	}

	@Test
	void aPassedDeadlineIsJudgedOnTheDaysUpToIt() {
		LocalDate today = DOWN.end().plusDays(20);
		TreeMap<LocalDate, Double> values = new TreeMap<>(along(DOWN, 1.0).values());
		DOWN.end().plusDays(1).datesUntil(today.plusDays(1)).forEach(day -> values.put(day, 70.0));

		Standing standing = weight(DOWN).judge(Series.of(values), today, null);

		assertThat(standing.state()).isEqualTo(State.notReached);
		assertThat(standing.until()).isEqualTo(DOWN.end());
		assertThat(standing.days()).hasSize(14).endsWith(DOWN.end());
	}

	@ParameterizedTest
	@CsvSource({ "0.04, reached", "0.1, notReached" })
	void aPassedDeadlineIsJudgedOnTheDecimalsTheOwnerReads(double behind, State state) {
		Line line = new Line(START, 84, 77.5, START.plusDays(130), null);

		assertThat(line.on(line.end().minusDays(6))).isEqualTo(77.8, within(1e-9));
		assertThat(weight(line)
			.judge(on(List.of(line.end().minusDays(7), line.end().minusDays(6), line.end().minusDays(5)),
					day -> line.on(day) + behind), line.end().plusDays(1), null)
			.state()).isEqualTo(state);
	}

	@ParameterizedTest
	@CsvSource({ "470, reached", "430, reached", "471, notReached", "429, notReached" })
	void aKeptNumberIsReachedWithinItsMargin(double value, State state) {
		Goal goal = new Goal(Measure.sleep, List.of(new Line(START, 440, 450, START.plusDays(60), 20.0)));

		assertThat(goal.judge(flat(value, START.plusDays(60), 14), START.plusDays(61), null).state())
			.isEqualTo(state);
	}

	@ParameterizedTest
	@CsvSource({ "95, reached", "94.9, notReached" })
	void aTypedNumberIsHeldAgainstTheTargetItself(double value, State state) {
		Goal goal = new Goal(Measure.typed, List.of(new Line(START, 80, 95, START.plusDays(60), null)));
		Series series = Series.of(Map.of(START.plusDays(50), value, START.plusDays(61), 200.0));

		assertThat(goal.judge(series, START.plusDays(62), null).state()).isEqualTo(state);
	}

	@Test
	void bedtimesAroundMidnightAverageMidnight() {
		Series series = Series.of(Map.of(START, Measure.bedtimeOf(LocalTime.of(23, 50)), START.plusDays(1),
				Measure.bedtimeOf(LocalTime.of(0, 10))));

		double average = Goal.current(Measure.bedtime, series, START.plusDays(1)).orElseThrow();

		assertThat(Measure.clockOf(average)).isEqualTo(LocalTime.MIDNIGHT);
	}

	@Test
	void trainingIsJudgedOn28DaysAndAPlanOn14EachAsAWeeksAmount() {
		LocalDate today = START.plusDays(40);
		Series series = on(today.minusDays(60).datesUntil(today).toList(),
				day -> day.isBefore(today.minusDays(14)) ? 0.0 : 1.0);
		Line line = new Line(START, 1, 5, START.plusDays(100), null);

		Standing training = new Goal(Measure.trainingSessions, List.of(line)).judge(series, today, null);
		Standing plan = new Goal(Measure.plan, List.of(line)).judge(series, today, null);

		assertThat(training.days()).hasSize(27).startsWith(today.minusDays(27));
		assertThat(training.now()).isEqualTo(7 * 14 / 27.0, within(1e-9));
		assertThat(training.moved()).isEqualTo(7, within(1e-9));
		assertThat(plan.days()).hasSize(13).startsWith(today.minusDays(13));
		assertThat(plan.now()).isEqualTo(7, within(1e-9));
	}

	@Test
	void mealsAndTrainingOfTheRunningDayAreInNoAverageYetAndANightIs() {
		Series series = flat(100, START, 10);

		for (Measure measure : List.of(Measure.protein, Measure.trainingMinutes, Measure.plan)) {
			assertThat(series.settledDays(measure, START, 14, START)).hasSize(9).doesNotContain(START);
		}
		assertThat(series.settledDays(Measure.sleep, START, 14, START)).hasSize(10).contains(START);
	}

	@Test
	void anUnfinishedDayIsInNoAverage() {
		Series series = new Series(flat(30, START, 10).values(), Set.of(START.minusDays(2)));

		assertThat(series.settledDays(Measure.trainingMinutes, START, 14, START)).hasSize(8)
			.doesNotContain(START.minusDays(2));
	}

	@Test
	void aSourceThatStoppedNamesItsReasonInPlaceOfAResult() {
		LocalDate today = START.plusWeeks(6);

		Standing standing = weight(DOWN).judge(along(DOWN, 0), today, StopReason.erased);

		assertThat(standing.state()).isEqualTo(State.stopped);
		assertThat(standing.stop()).isEqualTo(StopReason.erased);
		assertThat(weight(DOWN).judge(Series.of(Map.of()), today, StopReason.erased).state())
			.isEqualTo(State.stopped);
	}

	@Test
	void aSourceThatStoppedAfterTheLastDayLeavesTheResultAsLongAsEnoughDaysAreThere() {
		LocalDate later = DOWN.end().plusDays(5);

		for (StopReason reason : StopReason.values()) {
			Standing reached = weight(DOWN).judge(along(DOWN, 0), later, reason);
			assertThat(reached.state()).isEqualTo(State.reached);
			assertThat(reached.stop()).isNull();
			assertThat(weight(DOWN).judge(along(DOWN, 1), later, reason).state()).isEqualTo(State.notReached);

			Standing tooFew = weight(DOWN).judge(flat(78, DOWN.end(), 2), later, reason);
			assertThat(tooFew.state()).isEqualTo(State.stopped);
			assertThat(tooFew.stop()).isEqualTo(reason);
			assertThat(weight(DOWN).judge(along(DOWN, 0), DOWN.end(), reason).state()).as("its last day is not over")
				.isEqualTo(State.stopped);
		}
	}

	@Test
	void aLaterDeadlineOfAGoalPastItsTargetKeepsTheWantedDirection() {
		LocalDate day = START.plusWeeks(8);
		Goal goal = weight(DOWN).changed(day, 77, 78, day.plusWeeks(12), null)
			.changed(day.plusDays(1), 77, 78, day.plusWeeks(14), null);
		LocalDate later = day.plusWeeks(5);

		for (double now : new double[] { 77, 76, 78 }) {
			assertThat(goal.judge(flat(now, later, 60), later, null).state()).as("at %s", now)
				.isEqualTo(State.reachedEarly);
			assertThat(goal.judge(flat(now, day.plusWeeks(14), 60), day.plusWeeks(15), null).state()).as("at %s", now)
				.isEqualTo(State.reached);
		}
		assertThat(goal.judge(flat(78.3, later, 60), later, null).state()).isEqualTo(State.onTrack);
		assertThat(goal.judge(flat(80, later, 60), later, null).state()).isEqualTo(State.offTrack);
		assertThat(goal.judge(flat(80, day.plusWeeks(14), 60), day.plusWeeks(15), null).state())
			.isEqualTo(State.notReached);
	}

	@Test
	void aChangedTargetCanTurnTheWantedDirection() {
		LocalDate day = START.plusWeeks(8);
		Goal goal = weight(DOWN).changed(day, 77, 80, day.plusWeeks(12), null);

		assertThat(goal.judge(flat(76, day.plusWeeks(2), 14), day.plusWeeks(2), null).state()).isEqualTo(State.offTrack);
		assertThat(goal.judge(flat(80, day.plusWeeks(2), 14), day.plusWeeks(2), null).state())
			.isEqualTo(State.reachedEarly);
	}

	@Test
	void aLineEndsAfterItStarts() {
		assertThatIllegalArgumentException().isThrownBy(() -> new Line(START, 84, 78, START, null));
	}

	private static Goal weight(Line line) {
		return new Goal(Measure.weight, List.of(line));
	}

	/** A value on every day, {@code more} above the line. */
	private static Series along(Line line, double more) {
		return on(line.from().minusDays(14).datesUntil(line.end().plusDays(1)).toList(), day -> line.on(day) + more);
	}

	private static Series flat(double value, LocalDate last, int days) {
		return on(last.minusDays(days - 1L).datesUntil(last.plusDays(1)).toList(), day -> value);
	}

	private static Series on(List<LocalDate> days, Function<LocalDate, Double> value) {
		TreeMap<LocalDate, Double> values = new TreeMap<>();
		days.forEach(day -> values.put(day, value.apply(day)));
		return Series.of(values);
	}

}
