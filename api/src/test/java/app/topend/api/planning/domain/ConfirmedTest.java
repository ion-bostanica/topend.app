package app.topend.api.planning.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;

import org.junit.jupiter.api.Test;

import app.topend.api.planning.domain.Rule.NoSessionBetween;
import app.topend.api.planning.domain.Rule.NoTwoHardDays;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;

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
import static org.assertj.core.api.Assertions.assertThat;

class ConfirmedTest {

	private static final TrainingPlanVersion WEEK = version("week", Action.confirm, PlanKind.week, MON,
			days(MON, "EHEHRHR"));

	private static final TrainingPlanVersion TODAY = version("day", Action.confirm, PlanKind.day, THU, day(THU));

	@Test
	void theLastOneThatNamesADateSetsItWhateverItsKind() {
		Confirmed dayLast = Confirmed.of(List.of(WEEK, TODAY));
		assertThat(dayLast.days().type(THU)).isEqualTo(DayType.rest);
		assertThat(dayLast.setBy()).containsEntry(THU, TODAY).containsEntry(FRI, WEEK);

		TrainingPlanVersion again = version("other", Action.confirm, PlanKind.week, THU, days(THU, "HRER"));
		Confirmed weekLast = Confirmed.of(List.of(WEEK, TODAY, again));
		assertThat(weekLast.days().type(THU)).isEqualTo(DayType.hard);
		assertThat(weekLast.setBy()).containsEntry(THU, again).containsEntry(WED, WEEK);
	}

	@Test
	void aRemovedDateHasNoPlanAndNoEarlierOneComesBack() {
		Confirmed confirmed = Confirmed
			.of(List.of(WEEK, TODAY, version("day", Action.remove, PlanKind.day, THU, day(THU))));

		assertThat(confirmed.days().covers(THU)).isFalse();
		assertThat(confirmed.days().type(THU)).isNull();
		assertThat(confirmed.days().type(FRI)).isEqualTo(DayType.rest);
		assertThat(confirmed.setBy().get(THU).action()).isEqualTo(Action.remove);
	}

	@Test
	void aVersionChangesNoDateBeforeItsSaveDate() {
		for (Action action : List.of(Action.confirm, Action.change, Action.remove)) {
			Confirmed confirmed = Confirmed
				.of(List.of(WEEK, version("other", action, PlanKind.week, WED, days(MON, "RRRRRRR"))));

			assertThat(confirmed.days().type(MON)).isEqualTo(DayType.easy);
			assertThat(confirmed.days().type(TUE)).isEqualTo(DayType.hard);
			assertThat(confirmed.setBy()).containsEntry(TUE, WEEK);
			assertThat(confirmed.setBy().get(WED).action()).isEqualTo(action);
		}
	}

	@Test
	void whatIsNotConfirmedSetsNothing() {
		for (Action action : List.of(Action.propose, Action.edit, Action.reject)) {
			assertThat(Confirmed.of(List.of(version("week", action, PlanKind.week, MON, days(MON, "EEEEEEE")))))
				.isEqualTo(new Confirmed(Days.NONE, Map.of()));
		}
	}

	@Test
	void aPlanOfThursdayConfirmedOnFridaySetsFridayToSunday() {
		Days proposed = days(THU, "RHRE");
		Days confirmed = days(MON, "EREH");
		List<Rule> rules = List.of(new NoTwoHardDays("hard"));
		assertThat(RuleCheck.broken(proposed, confirmed, rules)).isEmpty();

		Days left = proposed.from(FRI);
		assertThat(RuleCheck.broken(left, confirmed, rules)).extracting(Broken::why)
			.containsExactly("Thursday 7 January and Friday 8 January are both hard.");

		Confirmed after = Confirmed.of(List.of(version("old", Action.confirm, PlanKind.week, MON, confirmed),
				version("new", Action.confirm, PlanKind.week, FRI, left)));
		assertThat(left.dates()).containsExactly(FRI, SAT, SUN);
		assertThat(after.days().type(THU)).isEqualTo(DayType.hard);
		assertThat(after.setBy().get(THU).planId()).isEqualTo("old");
	}

	@Test
	void aChangeOfSaturdayLeavesTodaySetByTheDayPlan() {
		Confirmed before = Confirmed.of(List.of(WEEK, TODAY));
		Days sent = before.days().from(THU).with(day(SAT, easy("09:30", 30)));

		Days changed = before.changed(sent);
		assertThat(changed.dates()).containsExactly(SAT);
		Confirmed after = Confirmed
			.of(List.of(WEEK, TODAY, version("week", Action.change, PlanKind.week, THU, changed)));
		assertThat(after.setBy()).containsEntry(THU, TODAY).containsEntry(FRI, WEEK);
		assertThat(after.days().type(SAT)).isEqualTo(DayType.easy);
	}

	@Test
	void anOverrideStaysWithItsFirstTimeUntilThePlanKeepsTheRule() {
		List<Rule> rules = List.of(new NoSessionBetween("window", LocalTime.of(21, 0), LocalTime.of(7, 0),
				new TreeSet<>(Set.of(FRI.getDayOfWeek()))));
		Days week = days(THU, "EREE").with(day(FRI, easy("21:30", 30)));
		Instant first = at(THU);
		Instant later = first.plusSeconds(3600);
		List<Overridden> atConfirm = Overridden.after(List.of(), week, week, Days.NONE, rules, first);
		assertThat(atConfirm).containsExactly(new Overridden("window", first));

		List<TrainingPlanVersion> saved = List.of(version("week", Action.confirm, PlanKind.week, THU, week));
		Confirmed confirmed = Confirmed.of(saved);
		Days whole = confirmed.ofPlan("week", saved);
		assertThat(whole).isEqualTo(week);

		Days saturday = day(SAT, easy("10:00", 30));
		assertThat(RuleCheck.broken(saturday, confirmed.days(), rules)).isEmpty();
		assertThat(Overridden.after(atConfirm, saturday, whole.with(saturday), confirmed.days(), rules, later))
			.isEqualTo(atConfirm);

		Days early = day(SAT, easy("06:00", 30));
		assertThat(RuleCheck.broken(early, confirmed.days(), rules)).hasSize(1);
		assertThat(Overridden.after(atConfirm, early, whole.with(early), confirmed.days(), rules, later))
			.isEqualTo(atConfirm);

		Days friday = day(FRI, easy("18:00", 30));
		assertThat(Overridden.after(atConfirm, friday, whole.with(friday), confirmed.days(), rules, later)).isEmpty();
	}

	@Test
	void aPlanHoldsOnlyItsOwnDays() {
		TrainingPlanVersion earlier = version("earlier", Action.confirm, PlanKind.week, MON, days(MON, "EEE"));
		TrainingPlanVersion week = version("week", Action.confirm, PlanKind.week, THU, days(THU, "EEEE"));
		List<TrainingPlanVersion> saved = List.of(earlier, week, TODAY);

		Days plan = Confirmed.of(saved).ofPlan("week", saved);
		assertThat(plan.dates()).containsExactly(THU, FRI, SAT, SUN);
		assertThat(plan.type(THU)).isEqualTo(DayType.rest);
		assertThat(Confirmed.of(saved).ofPlan("earlier", saved).dates()).containsExactly(MON, TUE, WED);
	}

	@Test
	void aLaterWeekTakesItsDaysFromEveryPlanAndADayPlanTakesNoneFromAWeek() {
		TrainingPlanVersion earlier = version("earlier", Action.confirm, PlanKind.week, MON, days(MON, "EEEE"));
		TrainingPlanVersion week = version("week", Action.confirm, PlanKind.week, THU, days(THU, "EEEE"));

		List<TrainingPlanVersion> dayFirst = List.of(earlier, TODAY, week);
		assertThat(Confirmed.of(dayFirst).ofPlan("earlier", dayFirst).dates()).containsExactly(MON, TUE, WED);
		assertThat(Confirmed.of(dayFirst).ofPlan(TODAY.planId(), dayFirst).dates()).isEmpty();
		List<TrainingPlanVersion> weekFirst = List.of(earlier, week, TODAY);
		assertThat(Confirmed.of(weekFirst).ofPlan(TODAY.planId(), weekFirst).dates()).containsExactly(THU);
		assertThat(Confirmed.of(weekFirst).lastOn(List.of(MON, FRI))).contains(week);
		assertThat(Confirmed.of(weekFirst).lastOn(List.of(SUN.plusDays(1)))).isEmpty();
	}

	@Test
	void aProposalWaitsUntilItIsAnsweredAskedAgainOrOver() {
		TrainingPlanVersion proposed = version("week", Action.propose, PlanKind.week, THU, days(THU, "EEEE"));
		TrainingPlanVersion edited = version("week", Action.edit, PlanKind.week, FRI, days(FRI, "REE"));
		TrainingPlanVersion day = version("day", Action.propose, PlanKind.day, THU, day(THU));
		List<TrainingPlanVersion> saved = List.of(proposed, day, edited);

		assertThat(waiting(saved, PlanKind.week, SUN, null)).isEqualTo(edited);
		assertThat(waiting(saved, PlanKind.week, SUN, at(THU))).isEqualTo(edited);
		assertThat(waiting(saved, PlanKind.week, SUN, at(THU).plusSeconds(1))).isNull();
		assertThat(waiting(saved, PlanKind.week, SUN.plusDays(1), null)).isNull();
		assertThat(waiting(saved, PlanKind.day, THU, null)).isEqualTo(day);
		assertThat(waiting(saved, PlanKind.day, FRI, null)).isNull();
		for (Action answer : List.of(Action.confirm, Action.reject)) {
			assertThat(waiting(List.of(proposed, edited, version("week", answer, PlanKind.week, FRI, days(FRI, "REE"))),
					PlanKind.week, FRI, null)).isNull();
		}
		TrainingPlanVersion newer = version("newer", Action.propose, PlanKind.week, FRI, days(FRI, "EEE"));
		assertThat(waiting(List.of(proposed, newer, edited), PlanKind.week, FRI, null)).isEqualTo(newer);
	}

	private static TrainingPlanVersion waiting(List<TrainingPlanVersion> saved, PlanKind kind, LocalDate today,
			Instant asked) {
		return TrainingPlanVersion.waiting(saved, kind, today, asked).orElse(null);
	}

	private static TrainingPlanVersion version(String planId, Action action, PlanKind kind, LocalDate savedOn,
			Days days) {
		return new TrainingPlanVersion(planId + "-" + action + "-" + savedOn, planId, null, action, kind, savedOn,
				"UTC", days, List.of(), List.of(), null, "owner-sub", at(savedOn));
	}

	private static Instant at(LocalDate date) {
		return date.atTime(12, 0).toInstant(ZoneOffset.UTC);
	}

}
