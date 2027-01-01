package app.topend.api.planning.domain;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import app.topend.api.planning.domain.Rule.Guidance;
import app.topend.api.planning.domain.Rule.MostSessions;
import app.topend.api.planning.domain.Rule.NoSessionBetween;
import app.topend.api.planning.domain.Rule.NoTwoHardDays;
import app.topend.api.planning.domain.Rule.RestDays;

import static app.topend.api.planning.domain.Week.EASY;
import static app.topend.api.planning.domain.Week.FRI;
import static app.topend.api.planning.domain.Week.MON;
import static app.topend.api.planning.domain.Week.SAT;
import static app.topend.api.planning.domain.Week.SUN;
import static app.topend.api.planning.domain.Week.THU;
import static app.topend.api.planning.domain.Week.TUE;
import static app.topend.api.planning.domain.Week.WED;
import static app.topend.api.planning.domain.Week.day;
import static app.topend.api.planning.domain.Week.days;
import static app.topend.api.planning.domain.Week.easy;
import static app.topend.api.planning.domain.Week.hard;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class RuleCheckTest {

	private static final Rule NO_TWO_HARD = new NoTwoHardDays("hard");

	@Test
	void ae8TwoHardDaysInARowAreNamed() {
		assertThat(why(days(MON, "EHHRERR"), Days.NONE, NO_TWO_HARD))
			.containsExactly("Tuesday 5 January and Wednesday 6 January are both hard.");
		assertThat(why(days(MON, "HRHEHRH"), Days.NONE, NO_TWO_HARD)).isEmpty();
	}

	@Test
	void hardOnSundayAndMondayIsInARowFromBothSides() {
		assertThat(why(day(MON, hard("18:00", 60)), days(SUN.minusWeeks(1), "H"), NO_TWO_HARD))
			.containsExactly("Sunday 3 January and Monday 4 January are both hard.");
		assertThat(why(day(SUN, hard("18:00", 60)), days(SUN.plusDays(1), "H"), NO_TWO_HARD))
			.containsExactly("Sunday 10 January and Monday 11 January are both hard.");
		assertThat(why(day(MON, hard("18:00", 60)), days(SUN.minusWeeks(1), "E"), NO_TWO_HARD)).isEmpty();
	}

	@Test
	void theLargestNumberIsKeptAndOneMoreIsNot() {
		Rule most = new MostSessions("most", 5);

		assertThat(why(days(MON, "EEEEERR"), Days.NONE, most)).isEmpty();
		assertThat(why(days(MON, "EEEEEER"), Days.NONE, most))
			.containsExactly("6 sessions from Monday to Sunday. The rule allows at most 5.");
	}

	@Test
	void theLeastRestIsKeptAndOneLessIsNot() {
		Rule least = rest(2);

		assertThat(why(days(MON, "EEEEERR"), Days.NONE, least)).isEmpty();
		assertThat(why(days(MON, "EEEEEER"), Days.NONE, least)).containsExactly(
				"1 day without a session from Monday to Sunday. The rule needs at least 2.");
	}

	@Test
	void aFixedRestDayHasNoSession() {
		Rule sundays = rest(0, DayOfWeek.SUNDAY);

		assertThat(why(days(MON, "EEEEEER"), Days.NONE, sundays)).isEmpty();
		assertThat(why(days(MON, "RRRRRRE"), Days.NONE, sundays)).containsExactly("Sunday 10 January has a session.");
	}

	@Test
	void aRuleWithBothPartsIsNamedOnce() {
		assertThat(why(days(MON, "EEEEEEE"), Days.NONE, rest(2, DayOfWeek.SUNDAY)))
			.containsExactly("Sunday 10 January has a session.");
	}

	@ParameterizedTest
	@CsvSource({ "11:00, 60, false", "11:00, 61, true", "13:59, 30, true", "14:00, 30, false", "12:30, 10, true",
			"11:00, 240, true" })
	void aSessionMeetsAWindowOnlyInsideIt(String start, int minutes, boolean broken) {
		Rule lunch = window("12:00", "14:00", FRI.getDayOfWeek());

		assertThat(why(day(FRI, easy(start, minutes)), Days.NONE, lunch)).hasSize(broken ? 1 : 0);
	}

	@Test
	void aWindowOverMidnightBelongsToTheDayItStartsOn() {
		Rule night = window("21:00", "07:00", DayOfWeek.FRIDAY);

		assertThat(why(day(SAT, easy("06:30", 30)), Days.NONE, night)).containsExactly(
				"Run on Saturday 9 January is at 06:30, for 30 minutes. That time still belongs to Friday.");
		assertThat(why(day(FRI, easy("06:30", 30)), Days.NONE, night)).isEmpty();
		assertThat(why(day(SAT, easy("07:00", 30)), Days.NONE, night)).isEmpty();
		assertThat(why(day(FRI, easy("20:30", 31)), Days.NONE, night))
			.containsExactly("Run on Friday 8 January is at 20:30, for 31 minutes.");
		assertThat(why(day(SAT, easy("21:00", 30)), Days.NONE, night)).isEmpty();
	}

	@Test
	void aWindowUntilMidnightEndsWithItsDay() {
		Rule late = window("22:00", "00:00", DayOfWeek.FRIDAY);

		assertThat(why(day(FRI, easy("23:00", 60)), Days.NONE, late)).hasSize(1);
		assertThat(why(day(SAT, easy("00:00", 30)), Days.NONE, late)).isEmpty();
	}

	@Test
	void inTheNightsTheClockChangesTheWallClockCounts() {
		LocalDate spring = LocalDate.of(2027, 3, 28);
		LocalDate autumn = LocalDate.of(2027, 10, 31);
		Rule early = window("03:00", "05:00", DayOfWeek.SUNDAY);

		for (LocalDate night : List.of(spring, autumn)) {
			assertThat(why(day(night, easy("01:30", 90)), Days.NONE, early)).isEmpty();
			assertThat(why(day(night, easy("01:30", 91)), Days.NONE, early)).hasSize(1);
		}
	}

	@Test
	void ae21TheLeastRestIsTakenInProportionToTheCoveredDays() {
		assertThat(why(days(THU, "EEEE"), Days.NONE, rest(2))).containsExactly(
				"No day without a session in the 4 days with a plan. The rule needs at least 1.");
		assertThat(why(days(THU, "EERE"), Days.NONE, rest(2))).isEmpty();
		assertThat(why(days(THU, "EEEE"), days(MON, "RR"), rest(2))).isEmpty();
	}

	@Test
	void theLargestNumberIsNotTakenInProportion() {
		assertThat(why(days(THU, "EEEE"), Days.NONE, new MostSessions("most", 4))).isEmpty();
		assertThat(why(days(THU, "EEEE"), days(MON, "E"), new MostSessions("most", 4))).hasSize(1);
	}

	@Test
	void ae26ADayPlanInAWeekThatKeepsEveryRuleFailsNone() {
		assertThat(why(day(THU, easy("12:00", 30)), days(MON, "RREEEEE"), NO_TWO_HARD, rest(2),
				new MostSessions("most", 5), window("21:00", "07:00", DayOfWeek.values())))
			.isEmpty();
	}

	@Test
	void whatWasOverriddenOnAnotherDayDoesNotRefuseAPlan() {
		Days confirmed = days(MON, "HHEEEEE").with(day(TUE, hard("06:00", 60)));
		Rule[] rules = { NO_TWO_HARD, rest(2), new MostSessions("most", 5),
				window("21:00", "07:00", DayOfWeek.values()) };

		assertThat(why(day(THU, easy("12:00", 30)), confirmed, rules)).isEmpty();
	}

	@Test
	void theSameBreakMadeWorseFails() {
		Days confirmed = days(MON, "HHEEEEE");

		assertThat(why(day(WED, hard("18:00", 60)), confirmed, NO_TWO_HARD))
			.containsExactly("Tuesday 5 January and Wednesday 6 January are both hard.");
		assertThat(why(day(THU, easy("12:00", 30), EASY), confirmed, new MostSessions("most", 5)))
			.containsExactly("8 sessions from Monday to Sunday. The rule allows at most 5.");
		assertThat(why(day(THU, EASY), days(MON, "EEERREE").with(day(FRI, EASY)), rest(2))).hasSize(1);
	}

	@Test
	void eachWeekAPlanTouchesIsCountedByItself() {
		assertThat(why(days(FRI, "EEEEEE"), Days.NONE, new MostSessions("most", 3))).isEmpty();
		assertThat(why(days(SAT, "EEEEEE"), Days.NONE, new MostSessions("most", 3))).hasSize(1);
	}

	@Test
	void brokenRulesComeInTheOwnersOrder() {
		Rule most = new MostSessions("most", 1);
		Rule guidance = new Guidance("text", "Long runs on Saturday");

		assertThat(RuleCheck.broken(days(MON, "HH"), Days.NONE, List.of(guidance, most, NO_TWO_HARD)))
			.extracting(broken -> broken.rule().id())
			.containsExactly("most", "hard");
		assertThat(RuleCheck.broken(days(MON, "HH"), Days.NONE, List.of(NO_TWO_HARD, guidance, most)))
			.extracting(broken -> broken.rule().id())
			.containsExactly("hard", "most");
	}

	@Test
	void onlyGuidanceIsNotChecked() {
		assertThat(new Guidance("text", "Long runs on Saturday").checked()).isFalse();
		assertThat(List.of(NO_TWO_HARD, rest(2), new MostSessions("most", 5),
				window("21:00", "07:00", DayOfWeek.FRIDAY)))
			.allMatch(Rule::checked);
	}

	@Test
	void aRuleReadsAsInTheDrawing() {
		assertThat(NO_TWO_HARD.words()).isEqualTo("No two hard days in a row");
		assertThat(rest(2, DayOfWeek.SUNDAY).words()).isEqualTo("Rest days: at least 2 a week, and always Sunday");
		assertThat(rest(0, DayOfWeek.MONDAY, DayOfWeek.FRIDAY).words())
			.isEqualTo("Rest days: always Monday and Friday");
		assertThat(new MostSessions("most", 1).words()).isEqualTo("At most 1 session a week");
		assertThat(new MostSessions("most", 5).words()).isEqualTo("At most 5 sessions a week");
		assertThat(window("21:00", "07:00", DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.WEDNESDAY).words())
			.isEqualTo("No session between 21:00 and 07:00, on Monday to Wednesday");
		assertThat(window("21:00", "07:00", DayOfWeek.MONDAY, DayOfWeek.TUESDAY, DayOfWeek.FRIDAY).words())
			.isEqualTo("No session between 21:00 and 07:00, on Monday, Tuesday and Friday");
		assertThat(window("21:00", "07:00", DayOfWeek.values()).words())
			.isEqualTo("No session between 21:00 and 07:00, on every day");
	}

	@Test
	void aRuleThatSaysNothingCannotBe() {
		assertThatIllegalArgumentException().isThrownBy(() -> rest(0));
		assertThatIllegalArgumentException().isThrownBy(() -> rest(8));
		assertThatIllegalArgumentException().isThrownBy(() -> new MostSessions("most", 0));
		assertThatIllegalArgumentException().isThrownBy(() -> window("07:00", "07:00", DayOfWeek.MONDAY));
		assertThatIllegalArgumentException().isThrownBy(() -> window("07:00", "08:00"));
	}

	private static List<String> why(Days plan, Days confirmed, Rule... rules) {
		return RuleCheck.broken(plan, confirmed, List.of(rules)).stream().map(Broken::why).toList();
	}

	private static Rule rest(int least, DayOfWeek... always) {
		return new RestDays("rest", least, new TreeSet<>(List.of(always)));
	}

	private static Rule window(String from, String to, DayOfWeek... on) {
		return new NoSessionBetween("window", LocalTime.parse(from), LocalTime.parse(to), new TreeSet<>(List.of(on)));
	}

}
