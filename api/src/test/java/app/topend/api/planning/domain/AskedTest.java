package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import app.topend.api.planning.domain.Aim.Kind;
import app.topend.api.planning.domain.Rule.NoSessionBetween;

import static app.topend.api.planning.domain.Week.EASY;
import static app.topend.api.planning.domain.Week.FRI;
import static app.topend.api.planning.domain.Week.GOAL;
import static app.topend.api.planning.domain.Week.SUN;
import static app.topend.api.planning.domain.Week.THU;
import static app.topend.api.planning.domain.Week.day;
import static app.topend.api.planning.domain.Week.days;
import static app.topend.api.planning.domain.Week.easy;
import static app.topend.api.planning.domain.Week.hard;
import static org.assertj.core.api.Assertions.assertThat;

class AskedTest {

	private static final Aim HABIT = new Aim(Kind.habit, "habit-1");

	private static final PlannedSession RUN = hard("07:00", 60);

	@Test
	void anAnswerNeedsEachDayOnce() {
		Asked week = week(Days.NONE);
		List<PlannedDay> whole = List.of(on(SUN), on(THU, EASY), on(FRI), on(FRI.plusDays(1)));

		assertThat(week.complete(new Answer(whole, null))).isTrue();
		assertThat(week.complete(new Answer(whole.subList(1, 4), null))).isFalse();
		List<PlannedDay> twice = new ArrayList<>(whole);
		twice.add(on(FRI));
		assertThat(week.complete(new Answer(twice, null))).isFalse();
		List<PlannedDay> another = new ArrayList<>(whole);
		another.add(on(SUN.plusDays(1)));
		assertThat(week.complete(new Answer(another, null))).isFalse();
	}

	@Test
	void anAnswerWithoutAPartIsNotComplete() {
		assertThat(week(Days.NONE).complete(null)).isFalse();
		assertThat(week(Days.NONE).complete(new Answer(null, null))).isFalse();
		assertThat(completeToday(new PlannedDay(null, List.of()))).isFalse();
		assertThat(completeToday(new PlannedDay(THU, null))).isFalse();
		assertThat(completeToday(new PlannedDay(THU, Arrays.asList(EASY, null)))).isFalse();
		assertThat(completeToday(on(THU, session(null, "Run", 30, Effort.easy, "Why.", GOAL)))).isFalse();
		assertThat(completeToday(on(THU, session("18:00", " ", 30, Effort.easy, "Why.", GOAL)))).isFalse();
		assertThat(completeToday(on(THU, session("18:00", "Run", 0, Effort.easy, "Why.", GOAL)))).isFalse();
		assertThat(completeToday(on(THU, session("18:00", "Run", 30, null, "Why.", GOAL)))).isFalse();
		assertThat(completeToday(on(THU, session("18:00", "Run", 30, Effort.easy, " ", GOAL)))).isFalse();
		assertThat(completeToday(on(THU, session("18:00", "Run", 30, Effort.easy, "Why.", null)))).isFalse();
	}

	@Test
	void aSessionServesAnActiveGoalOrHabit() {
		assertThat(completeToday(on(THU, session("18:00", "Run", 30, Effort.easy, "Why.", HABIT)))).isTrue();
		assertThat(completeToday(
				on(THU, session("18:00", "Run", 30, Effort.easy, "Why.", new Aim(Kind.goal, "goal-2"))))).isFalse();
		assertThat(completeToday(
				on(THU, session("18:00", "Run", 30, Effort.easy, "Why.", new Aim(Kind.habit, "goal-1"))))).isFalse();
	}

	@Test
	void aDayHasAtMostThreeSessionsTheOnesThatStayAmongThem() {
		PlannedSession[] three = { easy("13:00", 20), easy("15:00", 20), easy("17:00", 20) };

		assertThat(completeToday(on(THU, three))).isTrue();
		assertThat(completeToday(on(THU, three[0], three[1], three[2], EASY))).isFalse();
		assertThat(today(LocalTime.NOON, day(THU, RUN)).complete(new Answer(List.of(on(THU, three)), "Why.")))
			.isFalse();
	}

	@ParameterizedTest
	@CsvSource({ "11:59, 30, false", "12:00, 30, true", "23:00, 60, true", "23:00, 61, false" })
	void aSessionStartsAfterTheAskingAndEndsByMidnight(String start, int minutes, boolean complete) {
		assertThat(completeToday(on(THU, easy(start, minutes)))).isEqualTo(complete);
	}

	@Test
	void inTheNightsTheClockChangesTheLengthIsReadOnTheWallClock() {
		for (LocalDate night : List.of(LocalDate.of(2027, 3, 28), LocalDate.of(2027, 10, 31))) {
			Asked asked = new Asked(PlanKind.day, night, night, night.atStartOfDay(), Days.NONE, Set.of(GOAL));

			assertThat(asked.complete(new Answer(List.of(on(night, easy("00:00", 1440))), null))).isTrue();
			assertThat(asked.complete(new Answer(List.of(on(night, easy("00:00", 1441))), null))).isFalse();
		}
	}

	@Test
	void ae27TheMorningRunStaysAndTheDayStaysHard() {
		Asked asked = today(LocalTime.of(19, 0), day(THU, RUN, easy("20:00", 30)));
		Answer answer = new Answer(List.of(on(THU, easy("19:30", 20))), "Shorter, after a hard morning.");

		assertThat(asked.stays()).containsExactly(RUN);
		assertThat(asked.complete(answer)).isTrue();
		Days plan = asked.plan(answer);
		assertThat(plan.on(THU)).containsExactly(RUN, easy("19:30", 20));
		assertThat(plan.type(THU)).isEqualTo(DayType.hard);
	}

	@Test
	void aSessionThatStaysIsNotCheckedAgainAsANewOne() {
		Rule mornings = new NoSessionBetween("window", LocalTime.of(6, 0), LocalTime.of(9, 0),
				new TreeSet<>(Set.of(THU.getDayOfWeek())));
		Days confirmed = day(THU, RUN);
		Days plan = today(LocalTime.of(19, 0), confirmed)
			.plan(new Answer(List.of(on(THU, easy("19:30", 20))), "Why."));

		assertThat(RuleCheck.broken(plan, confirmed, List.of(mornings))).isEmpty();
		assertThat(RuleCheck.broken(plan, Days.NONE, List.of(mornings))).hasSize(1);
	}

	@Test
	void nothingOfTodayStaysInAPlanForOtherDays() {
		Asked next = new Asked(PlanKind.week, SUN.plusDays(1), SUN.plusDays(7), THU.atTime(19, 0), day(THU, RUN),
				Set.of(GOAL));

		assertThat(next.stays()).isEmpty();
		assertThat(next.complete(new Answer(
				SUN.plusDays(1).datesUntil(SUN.plusDays(8)).map(date -> on(date, easy("06:00", 30))).toList(), null)))
			.isTrue();
	}

	@Test
	void aDayPlanThatDiffersFromTheConfirmedDaySaysWhy() {
		Asked asked = today(LocalTime.NOON, day(THU, EASY));
		Answer rest = new Answer(List.of(on(THU)), null);

		assertThat(asked.complete(rest)).isFalse();
		assertThat(asked.complete(new Answer(rest.days(), " "))).isFalse();
		assertThat(asked.complete(new Answer(rest.days(), "You slept 5:10 h."))).isTrue();
		assertThat(asked.complete(new Answer(List.of(on(THU, EASY.because("In other words."))), null))).isTrue();
		assertThat(today(LocalTime.NOON, Days.NONE).complete(rest)).isTrue();
		assertThat(week(days(THU, "EEEE"))
			.complete(new Answer(THU.datesUntil(SUN.plusDays(1)).map(date -> on(date)).toList(), null))).isTrue();
	}

	@Test
	void aLongReasonIsCutAtAWord() {
		String words = "word ".repeat(40);
		Answer answer = new Answer(List.of(on(THU, EASY.because(words))), null);

		assertThat(completeToday(answer.days().getFirst())).isTrue();
		assertThat(today(LocalTime.NOON, Days.NONE).plan(answer).on(THU).getFirst().reason()).hasSize(159)
			.endsWith("word");
		assertThat(Reason.cut("a".repeat(160))).hasSize(160);
		assertThat(Reason.cut("a".repeat(160) + " b")).hasSize(160);
		assertThat(Reason.cut("a".repeat(161))).hasSize(160);
		assertThat(Reason.cut("a".repeat(159) + "\uD83C\uDFC3")).hasSize(159);
	}

	private static boolean completeToday(PlannedDay day) {
		return today(LocalTime.NOON, Days.NONE).complete(new Answer(List.of(day), null));
	}

	private static Asked today(LocalTime at, Days confirmed) {
		return new Asked(PlanKind.day, THU, THU, THU.atTime(at), confirmed, Set.of(GOAL, HABIT));
	}

	private static Asked week(Days confirmed) {
		return new Asked(PlanKind.week, THU, SUN, LocalDateTime.of(THU, LocalTime.NOON), confirmed, Set.of(GOAL));
	}

	private static PlannedDay on(LocalDate date, PlannedSession... sessions) {
		return new PlannedDay(date, List.of(sessions));
	}

	private static PlannedSession session(String start, String kind, int minutes, Effort effort, String reason,
			Aim aim) {
		return new PlannedSession(start == null ? null : LocalTime.parse(start), kind, minutes, effort, reason, aim);
	}

}
