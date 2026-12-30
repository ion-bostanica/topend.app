package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import app.topend.api.goals.domain.Habit.Result;
import app.topend.api.goals.domain.Habit.Version;
import app.topend.api.goals.domain.Week.Mark;
import app.topend.api.goals.domain.Week.State;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

/** A week is written as seven letters from Monday: y a day that holds, n one that does not, ? no value. */
class HabitTest {

	private static final LocalDate MONDAY = LocalDate.of(2026, 11, 2);

	private static final Condition PROTEIN = new Condition.OnDays(150.0, null, 5);

	@Test
	void aWeekThatUnknownDaysCouldHaveKeptIsNotDecidedAndLeavesTheStreak() {
		Result result = protein().judge(protein("yyyyynn", "yyyyyyy", "yyyyn??"), MONDAY.plusWeeks(3), null);

		assertThat(states(result)).containsExactly(State.kept, State.kept, State.notEnoughData, State.running);
		assertThat(result.streak()).isEqualTo(2);
	}

	@Test
	void aWeekThatUnknownDaysCouldNotHaveKeptIsMissedAndEndsTheStreak() {
		Result result = protein().judge(protein("yyyyynn", "yynnn??", "yyyyynn"), MONDAY.plusWeeks(3), null);

		assertThat(states(result)).containsExactly(State.kept, State.missed, State.kept, State.running);
		assertThat(result.streak()).isEqualTo(1);
	}

	@Test
	void aWeekIsMissedAsSoonAsItCannotBeReached() {
		Series series = protein("yyyyyyy", "nnyn");

		assertThat(last(protein().judge(series, MONDAY.plusDays(10), null)).state()).isEqualTo(State.running);
		Result friday = protein().judge(series, MONDAY.plusDays(11), null);
		assertThat(last(friday).state()).isEqualTo(State.missed);
		assertThat(friday.streak()).isZero();
	}

	@Test
	void theRunningWeekIsKeptAtItsNumberAndElseShowsHowFarItIs() {
		Series series = protein("yyyyyyy", "yyyyy");

		Week friday = last(protein().judge(series, MONDAY.plusDays(11), null));
		assertThat(friday.state()).isEqualTo(State.running);
		assertThat(friday.done()).isEqualTo(4);
		assertThat(friday.wanted()).isEqualTo(5);
		assertThat(friday.left()).isEqualTo(3);
		Result saturday = protein().judge(series, MONDAY.plusDays(12), null);
		assertThat(last(saturday).state()).isEqualTo(State.kept);
		assertThat(saturday.streak()).isEqualTo(2);
	}

	@Test
	void theWeekAHabitIsMadeInIsKeptFromDaysBeforeItOrNotJudged() {
		Habit habit = new Habit(Measure.protein, MONDAY.plusDays(3), List.of(new Version(MONDAY, PROTEIN)));

		assertThat(habit.judge(protein("yyyyynn"), MONDAY.plusWeeks(1), null).weeks().getFirst().state())
			.isEqualTo(State.kept);
		for (String four : List.of("yyyynnn", "nnnyyyy")) {
			assertThat(habit.judge(protein(four), MONDAY.plusWeeks(1), null).weeks().getFirst().state())
				.isEqualTo(State.notEnoughData);
		}
		assertThat(last(habit.judge(protein("nnnn"), MONDAY.plusDays(4), null)).state())
			.isEqualTo(State.notEnoughData);
	}

	@Test
	void weeksBeforeTheHabitWasMadeDoNotCount() {
		Habit habit = new Habit(Measure.protein, MONDAY.plusDays(10),
				List.of(new Version(MONDAY.plusWeeks(1), PROTEIN)));

		Result result = habit.judge(protein("yyyyyyy", "yyyyyyy"), MONDAY.plusWeeks(2), null);

		assertThat(result.weeks().getFirst().monday()).isEqualTo(MONDAY.plusWeeks(1));
		assertThat(result.streak()).isEqualTo(1);
	}

	@Test
	void aChangedConditionLeavesEarlierWeeksToTheEarlierOne() {
		Condition harder = new Condition.OnDays(150.0, null, 6);
		Habit habit = new Habit(Measure.protein, MONDAY,
				List.of(new Version(MONDAY.plusWeeks(2), harder), new Version(MONDAY, PROTEIN)));

		Result result = habit.judge(protein("yyyyynn", "yyyyynn", "yyyyynn"), MONDAY.plusWeeks(3), null);

		assertThat(states(result)).containsExactly(State.kept, State.kept, State.missed, State.running);
		assertThat(result.weeks()).extracting(Week::condition).containsExactly(PROTEIN, PROTEIN, harder, harder);
		assertThatIllegalArgumentException().isThrownBy(() -> new Version(MONDAY.plusDays(1), PROTEIN));
	}

	@Test
	void todayIsOpenWithAndWithoutAMealAndYesterdayWithoutOneIsUnknown() {
		LocalDate today = MONDAY.plusDays(2);

		assertThat(marks(last(protein().judge(protein("y??"), today, null)))).startsWith(Mark.held, Mark.unknown,
				Mark.open, Mark.open);
		assertThat(marks(last(protein().judge(protein("y?y"), today, null)))).startsWith(Mark.held, Mark.unknown,
				Mark.open, Mark.open);
	}

	@Test
	void theLastFourWeeksStayVisibleAndTheStreakIsLonger() {
		String kept = "yyyyynn";

		Result result = protein().judge(protein(kept, kept, kept, kept, kept, kept, kept), MONDAY.plusWeeks(7), null);

		assertThat(result.weeks()).hasSize(5).extracting(Week::monday).startsWith(MONDAY.plusWeeks(3));
		assertThat(result.streak()).isEqualTo(7);
	}

	@ParameterizedTest
	@CsvSource({ "60, held", "60.1, failed" })
	void aMaximumHoldsAtItsNumber(double value, Mark mark) {
		Habit habit = habit(Measure.fat, new Condition.OnDays(null, 60.0, 5));

		assertThat(marks(last(habit.judge(Series.of(Map.of(MONDAY, value)), MONDAY.plusDays(1), null))).getFirst())
			.isEqualTo(mark);
	}

	@Test
	void anAmountThatCanStillRiseDecidesOnlyWhatMoreOfItCannotChange() {
		Habit least = habit(Measure.trainingMinutes, new Condition.OnDays(30.0, null, 3));
		Habit most = habit(Measure.trainingMinutes, new Condition.OnDays(null, 30.0, 3));

		assertThat(today(least, 30)).isEqualTo(Mark.held);
		assertThat(today(least, 29)).isEqualTo(Mark.open);
		assertThat(today(most, 30)).isEqualTo(Mark.open);
		assertThat(today(most, 31)).isEqualTo(Mark.failed);
		Series unfinished = new Series(new TreeMap<>(Map.of(MONDAY, 29.0)), Set.of(MONDAY));
		assertThat(marks(last(least.judge(unfinished, MONDAY.plusDays(1), null))).getFirst()).isEqualTo(Mark.unknown);
	}

	@Test
	void aNightOfTodayIsFinal() {
		assertThat(today(habit(Measure.sleep, new Condition.OnDays(420.0, null, 5)), 419)).isEqualTo(Mark.failed);
	}

	@Test
	void aWeeklyTotalIsKeptWhenReachedAndMissedOnlyOnceTheWeekIsOver() {
		Habit yoga = habit(Measure.trainingSessions, new Condition.WeekTotal(3));
		TreeMap<LocalDate, Double> values = new TreeMap<>();
		MONDAY.datesUntil(MONDAY.plusWeeks(2)).forEach(day -> values.put(day, 0.0));
		values.put(MONDAY, 2.0);
		values.put(MONDAY.plusDays(6), 1.0);
		values.put(MONDAY.plusDays(8), 2.0);

		Week saturday = last(yoga.judge(Series.of(values), MONDAY.plusDays(5), null));
		assertThat(saturday.state()).isEqualTo(State.running);
		assertThat(saturday.done()).isEqualTo(2);
		assertThat(saturday.left()).isEqualTo(2);
		assertThat(last(yoga.judge(Series.of(values), MONDAY.plusDays(6), null)).state()).isEqualTo(State.kept);
		assertThat(states(yoga.judge(Series.of(values), MONDAY.plusWeeks(2), null))).containsExactly(State.kept,
				State.missed, State.running);
		values.remove(MONDAY.plusDays(12));
		assertThat(states(yoga.judge(Series.of(values), MONDAY.plusWeeks(2), null))).containsExactly(State.kept,
				State.notEnoughData, State.running);
	}

	@Test
	void aDayThatIsOverWithoutATickWasNotDone() {
		Habit habit = habit(Measure.tick, new Condition.OnDays(1.0, null, 6));

		Result result = habit.judge(Series.of(Map.of(MONDAY.plusWeeks(1), 1.0)), MONDAY.plusDays(9), null);

		assertThat(marks(last(result))).startsWith(Mark.held, Mark.failed, Mark.open, Mark.open);
		assertThat(today(habit, 1)).isEqualTo(Mark.held);
	}

	@Test
	void noWeekIsMissedForASourceThatStopped() {
		Result result = protein().judge(protein("yyyyynn", "yyyy???"), MONDAY.plusWeeks(3), StopReason.erased);

		assertThat(states(result)).containsExactly(State.kept, State.notEnoughData, State.notEnoughData,
				State.running);
		assertThat(result.streak()).isEqualTo(1);
		assertThat(result.stop()).isEqualTo(StopReason.erased);
	}

	private static Habit protein() {
		return habit(Measure.protein, PROTEIN);
	}

	private static Habit habit(Measure measure, Condition condition) {
		return new Habit(measure, MONDAY, List.of(new Version(MONDAY, condition)));
	}

	private static Series protein(String... weeks) {
		TreeMap<LocalDate, Double> values = new TreeMap<>();
		for (int week = 0; week < weeks.length; week++) {
			for (int day = 0; day < weeks[week].length(); day++) {
				char letter = weeks[week].charAt(day);
				if (letter != '?') {
					values.put(MONDAY.plusWeeks(week).plusDays(day), letter == 'y' ? 150.0 : 149.0);
				}
			}
		}
		return Series.of(values);
	}

	private static Mark today(Habit habit, double value) {
		return marks(last(habit.judge(Series.of(Map.of(MONDAY, value)), MONDAY, null))).getFirst();
	}

	private static Week last(Result result) {
		return result.weeks().getLast();
	}

	private static List<State> states(Result result) {
		return result.weeks().stream().map(Week::state).toList();
	}

	private static List<Mark> marks(Week week) {
		return week.days().stream().map(Week.Day::mark).toList();
	}

}
