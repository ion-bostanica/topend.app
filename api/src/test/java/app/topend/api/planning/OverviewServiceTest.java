package app.topend.api.planning;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.planning.application.port.in.OverviewUseCase.ConfirmedPlan;
import app.topend.api.planning.application.port.in.OverviewUseCase.Day;
import app.topend.api.planning.application.port.in.OverviewUseCase.Overview;
import app.topend.api.planning.application.port.in.OverviewUseCase.Served;
import app.topend.api.planning.application.port.in.OverviewUseCase.WaitingPlan;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.Origin;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.Recorded;
import app.topend.api.planning.domain.Trained;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import static app.topend.api.planning.World.FRI;
import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.SAT;
import static app.topend.api.planning.World.SUN;
import static app.topend.api.planning.World.THU;
import static app.topend.api.planning.World.TUE;
import static app.topend.api.planning.World.WED;
import static app.topend.api.planning.World.at;
import static app.topend.api.planning.World.day;
import static app.topend.api.planning.World.days;
import static app.topend.api.planning.World.session;
import static org.assertj.core.api.Assertions.assertThat;

/** What both plan screens show, worked out from the saved records (R162, R165, R182, R186). */
class OverviewServiceTest {

	private static final Aim BENCH = new Aim(Aim.Kind.goal, "goal-1");

	private final World world = new World();

	@BeforeEach
	void aGoal() {
		this.world.named.add(goal(BENCH.id(), true));
	}

	private static Named goal(String id, boolean active) {
		return new Named(new Aim(Aim.Kind.goal, id), active, "Bench press 80 kg", "typed", null, null, "kg", null, null,
				null, null);
	}

	private static Trained run(LocalDate date) {
		return new Trained(date.atTime(18, 12), "running", 2520L, 7100.0, 438, 141,
				null, 88.0, null, null);
	}

	private Overview overview() {
		return this.world.overview.overview().block();
	}

	private Day on(LocalDate date) {
		return overview().days().stream().filter(day -> day.date().equals(date)).findFirst().orElseThrow();
	}

	private Recorded.State recorded(LocalDate date) {
		return on(date).recorded() == null ? null : on(date).recorded().state();
	}

	private void ended(String id, PlanKind kind, End end, String rule) {
		PlanRequest asked = this.world.requestRecords.getLast();
		this.world.requestStore.save(new PlanRequest(id, kind, asked.first(), asked.last(), asked.askedOn(),
				asked.zone(), asked.askedAt(), end, rule, null, null, World.OWNER, this.world.now)).block();
	}

	@Test
	void withoutAGoalOrHabitTheAnswerSaysSoAndWithOnlyHiddenOnesItSaysThat() {
		this.world.named.clear();
		assertThat(overview().aims()).isEmpty();
		assertThat(overview().hidden()).isFalse();

		this.world.hidden = true;
		assertThat(overview().aims()).isEmpty();
		assertThat(overview().hidden()).isTrue();

		this.world.named.add(goal("goal-1", true));
		assertThat(overview().aims()).extracting(Served::aim).containsExactly(BENCH);
		assertThat(overview().hidden()).isTrue();
	}

	@Test
	void aRemovedGoalIsNoLongerThereAndAnEndedOneKeepsItsName() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRER"));

		this.world.named.clear();
		assertThat(overview().aims()).containsExactly(new Served(BENCH, null));

		this.world.named.add(goal("goal-1", false));
		this.world.named.add(goal("goal-2", false));
		assertThat(overview().aims()).as("an ended goal that no plan serves is left out")
			.containsExactly(new Served(BENCH, goal("goal-1", false)));
	}

	@Test
	void theDaysAreThisWeekAndTheNext() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRR"));

		assertThat(overview().days()).hasSize(14)
			.first()
			.satisfies(day -> assertThat(day.date()).isEqualTo(MON));
		assertThat(overview().days().getLast().date()).isEqualTo(SUN.plusDays(7));
		assertThat(on(TUE).planId()).isEqualTo("week");
		assertThat(on(TUE).type().name()).isEqualTo("rest");
		assertThat(on(SUN).planId()).isNull();
		assertThat(on(SUN).type()).isNull();
	}

	@Test
	void nothingRecordedIsSaidOnlyOfACompleteDay() {
		this.world.confirm("week", PlanKind.week, days(MON, "EEEREER"));
		this.world.now = at(THU, "12:00");
		this.world.watched(MON, true, run(MON));
		this.world.watched(TUE, true);
		this.world.watched(WED, false);

		assertThat(recorded(MON)).isEqualTo(Recorded.State.recorded);
		assertThat(on(MON).recorded().activities()).containsExactly(run(MON));
		assertThat(recorded(TUE)).isEqualTo(Recorded.State.nothing);
		assertThat(recorded(WED)).isEqualTo(Recorded.State.nothingYet);
		assertThat(recorded(THU)).isEqualTo(Recorded.State.nothingYet);
		assertThat(recorded(FRI)).isNull();

		this.world.watched.clear();
		assertThat(recorded(TUE)).as("without a watch").isEqualTo(Recorded.State.nothingYet);
	}

	@Test
	void whatIsRecordedTodayShowsWithoutAPlanAndADayBeforeWithoutAPlanIsLeftOut() {
		this.world.now = at(THU, "12:00");
		this.world.watched(WED, true, run(WED));
		this.world.watched(THU, false, run(THU));

		assertThat(recorded(THU)).isEqualTo(Recorded.State.recorded);
		assertThat(recorded(WED)).isNull();
	}

	@Test
	void aSessionOfTheOwnerSaysWhenItWasChangedOrAdded() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRER"));
		this.world.now = at(WED, "19:40");
		this.world
			.save("week", "week-3", "change",
					List.of(day(THU, session("21:15", "Intervals", 60, "hard")),
							day(SAT, session("18:00", "Run", 40, "easy"), session("19:00", "Swim", 30, "easy"))))
			.block();

		assertThat(on(MON).sessions()).extracting(Origin::byOwner).containsOnlyNulls();
		assertThat(on(THU).sessions()).singleElement().satisfies(changed -> {
			assertThat(changed.byOwner()).isEqualTo(at(WED, "19:40"));
			assertThat(changed.added()).isFalse();
		});
		assertThat(on(SAT).sessions()).satisfiesExactly(kept -> assertThat(kept.byOwner()).isNull(),
				added -> assertThat(added.added()).isTrue());
		assertThat(overview().confirmed()).singleElement().satisfies(week -> {
			assertThat(week.confirmedAt()).isEqualTo(at(MON, "08:00").plusMillis(1));
			assertThat(week.changedAt()).isEqualTo(at(WED, "19:40"));
			assertThat(week.about().touched()).isTrue();
			assertThat(week.about().last().id()).isEqualTo("week-3");
			assertThat(week.about().written()).isEqualTo(World.WRITTEN);
		});

		this.world.now = at(FRI, "08:00");
		this.world.save("week", "week-4", "change", List.of(day(SAT, session("18:00", "Run", 40, "easy"))))
			.block();
		assertThat(on(SAT).sessions()).extracting(Origin::byOwner).containsOnlyNulls();
		assertThat(on(THU).sessions()).extracting(Origin::byOwner).containsExactly(at(WED, "19:40"));
	}

	@Test
	void aDayPlanTellsWhatWasPlannedBeforeAndTheWeekKeepsItsDay() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRER"));
		this.world.now = at(THU, "07:20");
		this.world.confirm("day", PlanKind.day, days(THU, "E"));

		List<ConfirmedPlan> confirmed = overview().confirmed();

		assertThat(on(THU).planId()).isEqualTo("day");
		assertThat(on(THU).sessions()).extracting(Origin::byOwner).containsOnlyNulls();
		assertThat(confirmed).extracting(plan -> plan.about().last().planId()).containsExactly("week", "day");
		assertThat(confirmed.getFirst().dates()).hasSize(7);
		assertThat(confirmed.getFirst().before()).isNull();
		assertThat(confirmed.getFirst().about().seen()).isEqualTo("day-2");
		assertThat(confirmed.getLast().dates()).containsExactly(THU);
		assertThat(confirmed.getLast().changedAt()).isNull();
		assertThat(confirmed.getLast().about().touched()).isFalse();
		assertThat(confirmed.getLast().before()).singleElement()
			.satisfies(before -> assertThat(before.kind()).isEqualTo("Intervals"));
	}

	@Test
	void aRemovedPlanStaysForTheDaysThatAreOver() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRER"));
		this.world.now = at(THU, "07:20");
		this.world.save("week", "week-3", "remove", null).block();

		assertThat(overview().confirmed()).singleElement()
			.satisfies(week -> assertThat(week.dates()).containsExactly(MON, TUE, WED));
		assertThat(on(THU).planId()).isNull();
		assertThat(on(THU).sessions()).isEmpty();
		assertThat(on(WED).planId()).isEqualTo("week");
	}

	@Test
	void aPlanThatWaitsShowsWhatStaysAndWhatTheOwnerEdited() {
		this.world.confirm("week", PlanKind.week, List.of(day(THU, session("07:00", "Intervals", 60, "hard"))));
		this.world.now = at(THU, "07:20");
		this.world.ask("q", PlanKind.week, THU, SUN);
		this.world.now = at(THU, "07:21");
		this.world.propose("next", PlanKind.week, List.of(day(THU, session("07:00", "Intervals", 60, "hard")),
				day(FRI, session("07:00", "Run", 40, "easy"))));

		WaitingPlan waiting = overview().waiting().getFirst();
		assertThat(waiting.days().getFirst().sessions().getFirst().stays()).isTrue();
		assertThat(waiting.days().getLast().sessions().getFirst().stays()).isFalse();
		assertThat(waiting.about().touched()).isFalse();

		this.world.save("next", "next-2", "edit", List.of(day(FRI, session("17:00", "Run", 40, "easy")))).block();
		waiting = overview().waiting().getFirst();
		assertThat(waiting.about().touched()).isTrue();
		assertThat(waiting.about().last().id()).isEqualTo("next-2");
		assertThat(waiting.days().getLast().sessions().getFirst().origin().byOwner()).isEqualTo(at(THU, "07:21").plusMillis(1));
	}

	@Test
	void aRunningRequestShowsUntilItEnds() {
		this.world.now = at(THU, "07:20");
		this.world.ask("q", PlanKind.week, THU, SUN);

		assertThat(overview().running()).extracting(PlanRequest::id).containsExactly("q");
		assertThat(overview().outcomes()).isEmpty();
	}

	@Test
	void theRuleThatKeptFailingIsNamedAlsoAfterItWasRemoved() {
		this.world.rule("hard", World.NO_TWO_HARD);
		this.world.now = at(THU, "07:20");
		this.world.ask("q", PlanKind.week, THU, SUN);
		ended("q", PlanKind.week, End.rule, "hard");
		this.world.rules.remove("hard", "hard-2", "hard-1", World.OWNER).block();

		assertThat(overview().running()).isEmpty();
		assertThat(overview().outcomes()).singleElement()
			.satisfies(outcome -> assertThat(outcome.rule()).isEqualTo("No two hard days in a row"));

		this.world.now = at(FRI, "00:01");
		assertThat(overview().outcomes()).as("the day it was asked is over").isEmpty();
	}

	@ParameterizedTest
	@EnumSource(End.class)
	void onlyARequestThatGaveNoPlanHasAnOutcome(End end) {
		this.world.now = at(THU, "07:20");
		this.world.ask("q", PlanKind.day, THU, THU);
		ended("q", PlanKind.day, end, null);

		assertThat(overview().outcomes()).hasSize(end == End.written || end == End.erased ? 0 : 1);

		this.world.now = at(THU, "07:30");
		this.world.ask("later", PlanKind.day, THU, THU);
		assertThat(overview().outcomes()).isEmpty();
	}

}
