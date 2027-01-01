package app.topend.api.goals;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.MarkState;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.device.Refused;
import app.topend.api.goals.adapter.out.erase.SourceEraseSteps;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Source;
import app.topend.api.goals.domain.SourceErase;
import app.topend.api.goals.domain.Standing;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.goals.domain.Week;
import app.topend.api.goals.domain.Week.Mark;
import app.topend.api.goals.domain.Week.State;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.wearable.adapter.in.nutrition.RecordedTraining;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;

/** The results of R42 and R45 over the saved records of every source, through the real adapters. */
class StandingsServiceTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final LocalDate MONDAY = LocalDate.of(2026, 12, 28);

	private final World world = new World();

	private void everySource(LocalDate from) {
		this.world.creatine(KnownPlan.State.running, null);
		World.days(from, TODAY).forEach(day -> {
			boolean over = day.isBefore(TODAY);
			this.world.kg.put(day, 81.0);
			this.world.eat(day, 2400, 130);
			this.world.save(day, 450, over);
			this.world.train("a-" + day, day, "yoga", 30);
			this.world.marks.put(day, MarkState.done);
		});
	}

	@ParameterizedTest
	@CsvSource({ "weight, 81", "energy, 2400", "energyBalance, -100", "protein, 130", "carbs, 200", "fat, 70",
			"sleep, 450", "bedtime, 660", "wakeTime, 420", "sleepScore, 80", "naps, 20", "heartRateVariability, 50",
			"restingHeartRate, 52", "bodyBattery, 85", "plan, 7" })
	void aGoalOnEachMeasureStandsWhereTheRulesPutItsSeries(String measure, double value) {
		LocalDate from = TODAY.minusDays(20);
		everySource(from);
		this.world.goal("g", measure, value + 200, value + 400, TODAY.plusDays(60));

		StandingsUseCase.GoalEvidence evidence = this.world.standings.goal("g").block();

		Series same = Series.of(World.days(from, TODAY).collect(Collectors.toMap(Function.identity(), day -> daily(measure, value))));
		assertThat(evidence.goal().standing()).isEqualTo(evidence.goal().goal().rules().judge(same, TODAY, null));
		assertThat(evidence.goal().standing().now()).isEqualTo(value);
	}

	private static double daily(String measure, double value) {
		return measure.equals("plan") ? value / 7 : value;
	}

	@ParameterizedTest
	@CsvSource({ "sessions, 7", "minutes, 210", "km, 35", "kcal, 2100", "load, 350" })
	void aGoalOnTrainingAsksForAnAmountAWeek(String how, double aWeek) {
		everySource(TODAY.minusDays(40));
		this.world.goal("g", new GoalDraft("training", "yoga", how, null, null, null, "reach", aWeek, aWeek * 2,
				TODAY.plusDays(60), null));
		this.world.goal("other", new GoalDraft("training", "running", how, null, null, null, "reach", 0.0, aWeek,
				TODAY.plusDays(60), null));

		assertThat(this.world.standing("g").now()).isCloseTo(aWeek, within(1e-6));
		assertThat(this.world.standing("g").days()).hasSize(27).doesNotContain(TODAY);
		assertThat(this.world.standing("other").now()).isZero();
	}

	@ParameterizedTest
	@CsvSource({ "weight, 80", "protein, 120", "sleep, 420", "plan, 0" })
	void aHabitOnEachSourceHasTheWeeksOfTheRules(String measure, double least) {
		this.world.on(MONDAY.minusWeeks(2));
		this.world.habit("h", measure, least, 7);
		this.world.on(TODAY);
		everySource(MONDAY.minusWeeks(2));

		Habit.Result result = this.world.result("h");

		assertThat(result.weeks()).extracting(Week::state).containsExactly(State.kept, State.kept, State.running);
		assertThat(result.streak()).isEqualTo(2);
		assertThat(result.weeks().getLast().days()).extracting(Week.Day::mark)
			.startsWith(Mark.held, Mark.held)
			.endsWith(Mark.open);
	}

	@Test
	void aTypedNumberCountsByItsLatestEntryAndATickedHabitByItsTicks() {
		this.world.goal("g", "typed", 80, 95, TODAY.plusDays(90));
		this.world.goals.number("g", number("n-1", TODAY.minusDays(3), 85), World.OWNER).block();
		this.world.goals.number("g", number("n-2", TODAY.minusDays(1), 86), World.OWNER).block();
		this.world.now = this.world.now.plusSeconds(1);
		this.world.goals.number("g", number("n-3", TODAY.minusDays(1), 87), World.OWNER).block();
		this.world.habit("h", "tick", 1, 2);
		this.world.habits.tick("h", tick("t-1", MONDAY, null), World.OWNER).block();
		this.world.habits.tick("h", tick("t-2", TODAY, null), World.OWNER).block();

		assertThat(this.world.standing("g").now()).isEqualTo(87);
		assertThat(this.world.standings.goal("g").block().numbers()).extracting(each -> each.id())
			.containsExactly("n-3", "n-2", "n-1");
		assertThat(this.world.week("h").state()).isEqualTo(State.kept);
		assertThat(this.world.standings.today().block().habits().getFirst().tick()).isEqualTo("t-2");
		this.world.now = this.world.now.plusSeconds(1);
		this.world.habits.tick("h", tick("t-3", TODAY, true), World.OWNER).block();
		assertThat(this.world.week("h").state()).isEqualTo(State.running);
		assertThat(this.world.standings.today().block().habits().getFirst().tick()).isNull();
		Mockito.verifyNoInteractions(this.world.consumption, this.world.weighIns, this.world.sync, this.world.plans);
	}

	private static EntryDraft number(String id, LocalDate date, double value) {
		return new EntryDraft(id, null, null, date, value, null, null, null, 0L);
	}

	private static EntryDraft tick(String id, LocalDate date, Boolean removed) {
		return new EntryDraft(id, null, null, date, null, null, null, removed, 0L);
	}

	@Test
	void aSessionAddedByHandKeepsTheWeekOfItsHabitAloneAndNoFoodTargetChanges() {
		World.days(TODAY.minusDays(30), TODAY.minusDays(1)).forEach(day -> this.world.night(day, 450));
		this.world.train("a-1", MONDAY, "yoga", 45);
		this.world.train("a-2", MONDAY.plusDays(1), "yoga", 30);
		this.world.yoga("y", "yoga", "sessions", 3);
		this.world.yoga("other", "yoga", "sessions", 3);
		this.world.goal("g", new GoalDraft("training", "yoga", "sessions", null, null, null, "reach", 0.0, 3.0,
				TODAY.plusDays(60), null));
		Standing goalBefore = this.world.standing("g");
		List<DayTarget> targetsBefore = targets();
		assertThat(this.world.week("y").state()).isEqualTo(State.running);

		this.world.session("y", "s-1", MONDAY.plusDays(1), 40);

		assertThat(this.world.week("y").state()).isEqualTo(State.kept);
		assertThat(this.world.week("y").done()).isEqualTo(3);
		assertThat(this.world.week("other").done()).isEqualTo(2);
		assertThat(this.world.standing("g")).isEqualTo(goalBefore);
		assertThat(targets()).isEqualTo(targetsBefore);
		assertThat(this.world.standings.habit("y").block().sessions()).containsExactly(
				new StandingsUseCase.Done("a-2", MONDAY.plusDays(1), 30, false, false),
				new StandingsUseCase.Done("s-1", MONDAY.plusDays(1), 40, true, false),
				new StandingsUseCase.Done("a-1", MONDAY, 45, false, false));

		this.world.now = this.world.now.plusSeconds(1);
		this.world.habits
			.session("y", new EntryDraft("s-2", "s-1", "s-1", null, null, null, null, true, 0L), World.OWNER)
			.block();
		assertThat(this.world.week("y").done()).isEqualTo(2);
	}

	/** The real targets, with the energy the watch recorded. */
	private List<DayTarget> targets() {
		ProfileStore profiles = Mockito.mock(ProfileStore.class);
		SettingsStore settings = Mockito.mock(SettingsStore.class);
		BDDMockito.given(profiles.latest())
			.willReturn(Mono.just(new Profile("p", 180, LocalDate.of(1996, 12, 1), Profile.Sex.male, 80, MONDAY,
					"Europe/Berlin", World.OWNER, this.world.now)));
		BDDMockito.given(settings.history()).willReturn(Flux.empty());
		return new TargetsService(profiles, settings, (from, to) -> Mono.just(Map.of()),
				new RecordedTraining(this.world.watch.dayStore, this.world.watch.activityStore),
				PlannedDayTypePort.NOTHING_PLANNED, this.world.clock)
			.targets(MONDAY, TODAY)
			.block();
	}

	@Test
	void aSessionOnADayTheWatchHasNotFinishedCountsAndLeavesTheDayOpen() {
		this.world.whyStopped = SyncUseCase.WhyStopped.notConnected;
		this.world.on(MONDAY.minusWeeks(1));
		this.world.yoga("y", "any", "minutes", 90);
		this.world.session("y", "s-1", MONDAY.minusWeeks(1), 60);
		this.world.on(TODAY);

		Habit.Result result = this.world.result("y");

		assertThat(result.stop()).isEqualTo(StopReason.notConnected);
		assertThat(result.weeks().getFirst().done()).isEqualTo(60);
		assertThat(result.weeks()).extracting(Week::state).doesNotContain(State.missed);
	}

	@ParameterizedTest
	@CsvSource({ "notConnected, notConnected", "keyRefused, keyRefused", "stopped, syncStopped", "erased, erased" })
	void aStoppedSyncIsNamedAndNoWeekIsMissedForIt(SyncUseCase.WhyStopped why, StopReason reason) {
		this.world.on(MONDAY.minusWeeks(3));
		this.world.habit("h", "sleep", 420, 5);
		this.world.goal("g", "sleep", 400, 460, TODAY.plusDays(60));
		this.world.goal("w", "weight", 84, 80, TODAY.plusDays(60));
		this.world.on(TODAY);
		World.days(MONDAY.minusWeeks(3), MONDAY.minusWeeks(2).minusDays(1)).forEach(day -> this.world.night(day, 450));
		this.world.whyStopped = why;

		assertThat(this.world.result("h").stop()).isEqualTo(reason);
		assertThat(this.world.result("h").weeks()).extracting(Week::state)
			.containsExactly(State.kept, State.notEnoughData, State.notEnoughData, State.running);
		assertThat(this.world.standing("g").state()).isEqualTo(Standing.State.stopped);
		assertThat(this.world.standing("g").stop()).isEqualTo(reason);
		assertThat(this.world.standing("w").stop()).isNull();
	}

	@Test
	void aPlanThatEndedAndStartsAgainMissesNoWeekInBetween() {
		this.world.on(MONDAY.minusWeeks(3));
		this.world.creatine(KnownPlan.State.running, null);
		this.world.habit("h", "plan", 0, 6);
		World.days(MONDAY.minusWeeks(3), MONDAY.minusWeeks(2).minusDays(1))
			.forEach(day -> this.world.marks.put(day, MarkState.done));
		this.world.creatine(KnownPlan.State.running, null,
				new KnownPlan.Gap(MONDAY.minusWeeks(2), MONDAY.minusDays(1)));

		this.world.on(MONDAY.minusDays(3));
		assertThat(this.world.result("h").stop()).isEqualTo(StopReason.planEnded);
		assertThat(this.world.result("h").streak()).isEqualTo(1);

		this.world.on(TODAY);
		assertThat(this.world.result("h").stop()).isNull();
		assertThat(this.world.result("h").streak()).isEqualTo(1);
		assertThat(this.world.result("h").weeks()).extracting(Week::state)
			.containsExactly(State.kept, State.notEnoughData, State.notEnoughData, State.running);
	}

	@Test
	void aPlanThatEndedOrWasRemovedIsNamedAndNoWeekIsMissedForIt() {
		this.world.on(MONDAY.minusWeeks(2));
		this.world.creatine(KnownPlan.State.running, null);
		this.world.habit("h", "plan", 0, 6);
		this.world.on(TODAY);
		World.days(MONDAY.minusWeeks(2), MONDAY.minusWeeks(1)).forEach(day -> this.world.marks.put(day, MarkState.done));

		this.world.creatine(KnownPlan.State.ended, MONDAY.minusWeeks(1));
		assertThat(this.world.result("h").stop()).isEqualTo(StopReason.planEnded);
		assertThat(this.world.result("h").weeks()).extracting(Week::state)
			.containsExactly(State.kept, State.notEnoughData, State.running);

		this.world.creatine(KnownPlan.State.removed, null);
		StandingsUseCase.HabitNow removed = this.world.standings.habit("h").block().habit();
		assertThat(removed.result().stop()).isEqualTo(StopReason.planRemoved);
		assertThat(removed.result().weeks()).extracting(Week::state).doesNotContain(State.missed);
		assertThat(removed.planName()).isEqualTo("Creatine");
	}

	@Test
	void aDayWithoutAMarkIsUnknownAndASkippedOneIsNotDone() {
		this.world.creatine(KnownPlan.State.running, null);
		this.world.habit("h", "plan", 0, 6);
		this.world.marks.put(MONDAY, MarkState.skipped);

		assertThat(this.world.week("h").days()).extracting(Week.Day::mark)
			.startsWith(Mark.failed, Mark.unknown, Mark.open);
	}

	@ParameterizedTest
	@EnumSource(names = { "meals", "plans", "weighIns" })
	void anErasedSourceIsNamedUntilAnUndoOrARecordSavedSince(Source source) {
		this.world.on(MONDAY.minusWeeks(2));
		fill(source, MONDAY.minusWeeks(2));
		String measure = Map.of(Source.meals, "protein", Source.plans, "plan", Source.weighIns, "weight").get(source);
		this.world.habit("h", measure, 0, 7);
		this.world.on(TODAY);
		EraseSteps steps = steps(source);
		steps.beforeErase(steps.part()).block();
		Instant erasedAt = this.world.now;
		assertThat(this.world.result("h").stop()).as("its records are there still").isNull();
		empty();

		assertThat(this.world.result("h").stop()).isEqualTo(StopReason.erased);
		assertThat(this.world.result("h").weeks()).extracting(Week::state).doesNotContain(State.missed);

		this.world.on(TODAY.plusDays(60));
		assertThat(this.world.result("h").stop()).isEqualTo(StopReason.erased);
		fill(source, TODAY.plusDays(1));
		assertThat(this.world.result("h").stop()).isNull();

		empty();
		steps.afterUndo(erasedAt).block();
		assertThat(this.world.result("h").stop()).isNotEqualTo(StopReason.erased);
	}

	private void fill(Source source, LocalDate day) {
		switch (source) {
			case meals -> this.world.eat(day, 2000, 100);
			case plans -> this.world.creatine(KnownPlan.State.running, null);
			default -> this.world.kg.put(day, 80.0);
		}
	}

	private void empty() {
		this.world.meals.clear();
		this.world.known.clear();
		this.world.kg.clear();
	}

	private EraseSteps steps(Source source) {
		Part part = Map.of(Source.meals, Part.meals, Source.plans, Part.care, Source.weighIns, Part.targets).get(source);
		return new SourceEraseSteps.Noted(part, source, this.world.eraseStore, this.world.clock);
	}

	@Test
	void anUndoTakesOnlyTheNoteOfItsOwnEraseAwayHoweverOftenItRuns() {
		EraseSteps meals = steps(Source.meals);
		meals.beforeErase(Part.meals).block();
		Instant first = this.world.now.plusSeconds(1);
		this.world.now = this.world.now.plusSeconds(60);
		meals.beforeErase(Part.all).block();
		Instant second = this.world.now.plusSeconds(1);

		meals.afterUndo(second).block();
		meals.afterUndo(second).block();
		assertThat(SourceErase.standing(List.copyOf(this.world.erases.values()))).containsOnlyKeys(Source.meals);
		meals.afterUndo(first).block();
		assertThat(SourceErase.standing(List.copyOf(this.world.erases.values()))).isEmpty();
	}

	@Test
	void aCorrectedMealAndANightGarminChangedChangeTheNextAnswer() {
		World.days(MONDAY, TODAY.minusDays(1)).forEach(day -> {
			this.world.eat(day, 2000, 130);
			this.world.night(day, 450);
		});
		this.world.habit("p", "protein", 120, 2);
		this.world.habit("s", "sleep", 420, 2);
		assertThat(this.world.week("p").state()).isEqualTo(State.kept);
		assertThat(this.world.week("s").state()).isEqualTo(State.kept);

		this.world.eat(MONDAY, 2000, 90);
		this.world.night(MONDAY, 300);

		assertThat(this.world.week("p").days().getFirst().mark()).isEqualTo(Mark.failed);
		assertThat(this.world.week("p").done()).isEqualTo(1);
		assertThat(this.world.week("s").done()).isEqualTo(1);
	}

	@Test
	void theWeekOfTheChangeOfClocksHasSevenDaysAndItsNightsTheirClockTimes() {
		LocalDate sunday = LocalDate.of(2026, 10, 25);
		this.world.on(sunday);
		this.world.habit("h", "wakeTime", 420, 7);
		World.days(sunday.minusDays(6), sunday).forEach(day -> this.world.night(day, 450));

		assertThat(this.world.week("h").days()).extracting(Week.Day::date)
			.containsExactlyElementsOf(World.days(sunday.minusDays(6), sunday).toList());
		assertThat(this.world.week("h").state()).isEqualTo(State.kept);
	}

	@Test
	void aChangeOfTheZoneMovesToday() {
		this.world.habit("h", "tick", 1, 5);
		this.world.now = Instant.parse("2026-12-30T23:30:00Z");
		assertThat(this.world.standings.overview().block().today()).isEqualTo(TODAY.plusDays(1));

		this.world.zone = ZoneId.of("America/New_York");

		assertThat(this.world.standings.overview().block().today()).isEqualTo(TODAY);
		assertThat(this.world.week("h").left()).isEqualTo(5);
	}

	@Test
	void aScreenWithFiveGoalsAndFiveHabitsAsksEachSourceOnce() {
		everySource(TODAY.minusDays(60));
		for (String measure : List.of("weight", "protein", "energyBalance", "sleep", "plan")) {
			this.world.goal("g-" + measure, measure, 1, 2, TODAY.plusDays(60));
			this.world.habit("h-" + measure, measure, 1, 3);
		}
		Mockito.clearInvocations(this.world.consumption, this.world.targets, this.world.weighIns, this.world.watchDays,
				this.world.sync, this.world.careDays, this.world.plans);

		StandingsUseCase.Overview overview = this.world.standings.overview().block();

		assertThat(overview.goals()).hasSize(5);
		assertThat(overview.habits()).hasSize(5);
		LocalDate from = TODAY.minusDays(42);
		Mockito.verify(this.world.consumption).days(from, TODAY, this.world.zone);
		Mockito.verify(this.world.targets).targets(from, TODAY);
		Mockito.verify(this.world.weighIns).weighIns();
		Mockito.verify(this.world.watchDays).days(from, TODAY);
		Mockito.verify(this.world.sync).whyStopped();
		Mockito.verify(this.world.careDays).days(from, TODAY);
		Mockito.verify(this.world.plans).known();
		Mockito.verifyNoMoreInteractions(this.world.consumption, this.world.targets, this.world.weighIns,
				this.world.watchDays, this.world.sync, this.world.careDays, this.world.plans);
	}

	@Test
	void anEndedGoalStandsAsOnItsLastDayAndIsNotJudgedInTheList() {
		everySource(TODAY.minusDays(20));
		this.world.goal("g", "weight", 84, 80, TODAY.plusDays(60));
		this.world.goals.end("g", "g-2", "finished", World.OWNER).block();
		this.world.on(TODAY.plusDays(40));
		this.world.kg.put(TODAY.plusDays(39), 70.0);

		StandingsUseCase.GoalEvidence evidence = this.world.standings.goal("g").block();

		assertThat(evidence.today()).isEqualTo(TODAY);
		assertThat(evidence.goal().standing().now()).isEqualTo(81);
		assertThat(this.world.standings.overview().block().endedGoals().getFirst().standing()).isNull();
	}

	@Test
	void aGoalPastItsLastDayKeepsItsResultWhenTheSyncStopsLaterInTheListAndOnItsPage() {
		everySource(TODAY.minusDays(20));
		this.world.goal("g", "sleep", 400, 440, TODAY.plusDays(1));
		this.world.on(TODAY.plusDays(4));
		assertThat(this.world.standing("g").state()).isEqualTo(Standing.State.reached);

		this.world.whyStopped = SyncUseCase.WhyStopped.keyRefused;

		assertThat(this.world.standing("g").state()).isEqualTo(Standing.State.reached);
		Standing listed = this.world.standings.overview().block().goals().getFirst().standing();
		assertThat(listed.state()).isEqualTo(Standing.State.reached);
		assertThat(listed.stop()).isNull();
	}

	@Test
	void aLaterDeadlineAloneKeepsAGoalReachedEarlyAndItsLineStartsAtTheTarget() {
		this.world.goal("g", "weight", 84, 78, TODAY.plusDays(60));
		World.days(TODAY.minusDays(20), TODAY).forEach(day -> this.world.kg.put(day, 77.0));
		this.world.on(TODAY.plusDays(1));
		this.world.goals
			.change("g", "g-2", new GoalDraft(null, null, null, null, null, null, null, 77.0, 78.0, TODAY.plusDays(90),
					null), World.OWNER)
			.block();
		assertThat(this.world.standing("g").state()).isEqualTo(Standing.State.reachedEarly);

		World.days(TODAY.plusDays(1), TODAY.plusDays(15)).forEach(day -> this.world.kg.put(day, 76.0));
		this.world.on(TODAY.plusDays(15));

		assertThat(this.world.standing("g").state()).isEqualTo(Standing.State.reachedEarly);
		assertThat(this.world.standings.goal("g").block().goal().goal().lineStart()).isEqualTo(78);
		assertThat(this.world.standings.goal("g").block().goal().goal().latest().start()).isEqualTo(77);
	}

	@Test
	void aRemovedOrUnknownOneIsNotFound() {
		this.world.goal("g", "weight", 84, 80, TODAY.plusDays(60));
		this.world.goals.remove("g", "g-2", World.OWNER).block();

		assertThatThrownBy(() -> this.world.standings.goal("g").block())
			.isInstanceOf(StandingsUseCase.Unknown.class);
		assertThatThrownBy(() -> this.world.standings.habit("nope").block())
			.isInstanceOf(StandingsUseCase.Unknown.class);
	}

	@Test
	void theStartOfANewGoalIsTheAverageAndTheDaysItRestsOn() {
		this.world.kg.put(TODAY, 80.0);
		this.world.kg.put(TODAY.minusDays(13), 81.0);
		this.world.kg.put(TODAY.minusDays(14), 99.0);

		StandingsUseCase.Now now = this.world.standings.now(new Measured.Draft("weight", null, null, null, null)).block();

		assertThat(now.now()).isEqualTo(80.5);
		assertThat(now.days()).containsExactly(TODAY.minusDays(13), TODAY);
		assertThat(this.world.standings.now(new Measured.Draft("typed", null, null, null, null)).block().now()).isNull();
		assertThatThrownBy(() -> this.world.standings.now(new Measured.Draft("tick", null, null, null, null)).block())
			.isInstanceOf(Refused.class);
	}

}
