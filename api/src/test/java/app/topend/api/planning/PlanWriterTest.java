package app.topend.api.planning;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.device.Refused;
import app.topend.api.planning.adapter.in.erase.PlanEraseSteps;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.NoAim;
import app.topend.api.planning.application.port.in.OverviewUseCase.Overview;
import app.topend.api.planning.application.port.in.PlanAsk;
import app.topend.api.planning.application.port.in.PlanRequestsUseCase.Asking;
import app.topend.api.planning.application.port.out.PlanAi;
import app.topend.api.planning.application.port.out.PlanAi.Reply;
import app.topend.api.planning.application.port.out.RequestStore;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Answer;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.PlannedDay;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.slf4j.LoggerFactory;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;

import static app.topend.api.planning.World.FRI;
import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.NO_TWO_HARD;
import static app.topend.api.planning.World.OWNER;
import static app.topend.api.planning.World.SAT;
import static app.topend.api.planning.World.SUN;
import static app.topend.api.planning.World.THU;
import static app.topend.api.planning.World.at;
import static app.topend.api.planning.World.day;
import static app.topend.api.planning.World.days;
import static app.topend.api.planning.World.session;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** A saved request becomes a plan that keeps the rules, or the reason why there is none. */
@Timeout(value = 20, threadMode = Timeout.ThreadMode.SEPARATE_THREAD)
class PlanWriterTest {

	private static final Aim GOAL = new Aim(Aim.Kind.goal, "goal-1");

	private static final Made MADE_ONCE = new Made("answering-model", 0, 1000, 1);

	private final World world = new World();

	private final ListAppender<ILoggingEvent> logged = new ListAppender<>();

	private final Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);

	@BeforeEach
	void thursdayNoonWithAGoal() {
		this.world.now = at(THU, "12:00");
		this.world.named.add(goal("goal-1", "Bench press secret"));
		this.logged.start();
		this.root.addAppender(this.logged);
	}

	@AfterEach
	void stopReadingTheLog() {
		this.root.detachAppender(this.logged);
	}

	private static Named goal(String id, String name) {
		return new Named(new Aim(Aim.Kind.goal, id), true, name, "typed", null, null, "kg", null, null, null, null);
	}

	private static PlannedDay planned(LocalDate date, PlannedSession... sessions) {
		return new PlannedDay(date, List.of(sessions));
	}

	private static PlannedSession of(String start, Effort effort, String aim) {
		return new PlannedSession(LocalTime.parse(start), "Intervals", 60, effort, "Slept badly, a private reason.",
				new Aim(Aim.Kind.goal, aim));
	}

	/** Days in a row: H is a hard one, E an easy one, R a rest day. */
	private static Answer answer(LocalDate first, String types) {
		List<PlannedDay> days = new ArrayList<>();
		for (int i = 0; i < types.length(); i++) {
			days.add(types.charAt(i) == 'R' ? planned(first.plusDays(i)) : planned(first.plusDays(i),
					of("18:00", types.charAt(i) == 'H' ? Effort.hard : Effort.easy, "goal-1")));
		}
		return new Answer(days, null);
	}

	private static Reply reply(Answer answer) {
		return new Reply(answer, "answering-model", 1000);
	}

	/** The answers in turn; once more than these is an error of the test. */
	private void answers(Answer... answers) {
		List<Answer> left = new ArrayList<>(Arrays.asList(answers));
		this.world.ai = task -> Mono.just(reply(left.removeFirst()));
	}

	private Asking ask(String id, String kind, String week) {
		return this.world.writer.ask(new PlanAsk(id, kind, week), OWNER).block();
	}

	private Asking week(String id) {
		return ask(id, "week", "now");
	}

	private PlanRequest request(String id) {
		return this.world.requestRecords.stream().filter(request -> request.id().equals(id)).findFirst().orElseThrow();
	}

	private Overview overview() {
		return this.world.overview.overview().block();
	}

	private End shown() {
		return overview().outcomes().getFirst().request().end();
	}

	private void pass(Duration time) {
		this.world.now = this.world.now.plus(time);
		this.world.timer.advanceTimeBy(time);
	}

	@Test
	void aWeekPlanIsSavedAndWaitsForTheOwner() {
		answers(answer(THU, "ERHR"));

		assertThat(week("r").there()).isFalse();

		assertThat(request("r")).satisfies(request -> {
			assertThat(request.first()).isEqualTo(THU);
			assertThat(request.last()).isEqualTo(SUN);
			assertThat(request.end()).isEqualTo(End.written);
			assertThat(request.made()).isEqualTo(MADE_ONCE);
		});
		assertThat(this.world.planRecords).singleElement().satisfies(version -> {
			assertThat(version.action()).isEqualTo(Action.propose);
			assertThat(version.planId()).isEqualTo("r").isEqualTo(request("r").planId());
			assertThat(version.author()).isEqualTo(OWNER);
			assertThat(version.written().aims()).containsExactly(GOAL);
			assertThat(version.written().reason()).isNull();
			assertThat(version.written().made()).isEqualTo(MADE_ONCE);
		});
		assertThat(overview().waiting()).hasSize(1);
		assertThat(overview().running()).isEmpty();
		assertThat(this.world.types()).as("nothing counts before a confirm").isEmpty();
	}

	@Test
	void theNextWeekIsMondayToSundayAndADayPlanIsForToday() {
		ask("w", "week", "next");
		ask("d", "day", null);

		assertThat(request("w").first()).isEqualTo(MON.plusWeeks(1));
		assertThat(request("w").last()).isEqualTo(SUN.plusWeeks(1));
		assertThat(request("d").first()).isEqualTo(THU).isEqualTo(request("d").last());
		assertThat(this.world.tasks.getFirst()).contains("Monday 2027-01-11", "Sunday 2027-01-17")
			.doesNotContain("2027-01-10", "2027-01-18", "Today");
	}

	@Test
	void onASundayThisWeekIsThatDayAlone() {
		this.world.now = at(SUN, "09:00");
		week("w");

		assertThat(request("w").first()).isEqualTo(SUN).isEqualTo(request("w").last());
	}

	@Test
	void ae8TwoHardDaysInARowAreSentBackAndNeverShown() {
		this.world.rule("hard", NO_TWO_HARD);
		answers(answer(THU, "RHHR"), answer(THU, "HRHR"));

		week("r");

		assertThat(this.world.tasks).hasSize(2);
		assertThat(this.world.tasks.getFirst()).doesNotContain("Your last plan");
		assertThat(this.world.tasks.getLast()).contains("No two hard days in a row",
				"Friday 8 January and Saturday 9 January are both hard.");
		assertThat(this.world.planRecords).singleElement()
			.satisfies(version -> assertThat(version.days().on(SAT)).hasSize(1))
			.satisfies(version -> assertThat(version.days().on(FRI)).isEmpty());
		assertThat(request("r").made()).isEqualTo(new Made("answering-model", 0, 2000, 2));
	}

	@Test
	void ae12AfterFourBrokenAnswersTheFirstRuleInTheOwnersOrderIsNamedAndNoPlanIsAnywhere() {
		this.world.rule("hard", NO_TWO_HARD);
		this.world.rule("nights", World.NO_NIGHTS);
		this.world.rules.order(List.of("nights", "hard"), OWNER).block();
		PlannedDay late = planned(THU, of("21:30", Effort.hard, "goal-1"));
		Answer both = new Answer(List.of(late, planned(FRI, of("18:00", Effort.hard, "goal-1")), planned(SAT), planned(SUN)),
				null);
		answers(both, both, both, both);

		week("r");

		assertThat(this.world.tasks).hasSize(4);
		assertThat(request("r").end()).isEqualTo(End.rule);
		assertThat(request("r").ruleId()).isEqualTo("nights");
		assertThat(request("r").planId()).isNull();
		assertThat(request("r").made().answers()).isEqualTo(4);
		assertThat(this.world.planRecords).isEmpty();
		assertThat(overview()).satisfies(all -> {
			assertThat(all.waiting()).isEmpty();
			assertThat(all.outcomes()).singleElement()
				.satisfies(outcome -> assertThat(outcome.rule()).startsWith("No session between 21:00 and 07:00"));
		});
	}

	@Test
	void anAnswerThatIsNotCompleteUsesUpARewriteAndFourOfThemEndAsPart() {
		Answer missesSunday = answer(THU, "ERE");
		Answer late = new Answer(List.of(planned(THU, of("23:30", Effort.easy, "goal-1")), planned(FRI), planned(SAT),
				planned(SUN)), null);
		answers(missesSunday, null, late, answer(THU, "RRRRR"));

		week("r");

		assertThat(request("r").end()).isEqualTo(End.part);
		assertThat(request("r").made().answers()).isEqualTo(4);
		assertThat(this.world.tasks.subList(1, 4)).allSatisfy(task -> assertThat(task).contains("was not complete"));
		assertThat(this.world.planRecords).isEmpty();
		assertThat(shown()).isEqualTo(End.part);
	}

	@Test
	void ofBothKindsTheLastAnswerNamesTheReason() {
		this.world.rule("hard", NO_TWO_HARD);
		answers(null, answer(THU, "HHRR"), null, answer(THU, "HHRR"));
		week("rule");
		assertThat(request("rule").end()).isEqualTo(End.rule);
		assertThat(request("rule").ruleId()).isEqualTo("hard");

		answers(answer(THU, "HHRR"), answer(THU, "HHRR"), answer(THU, "HHRR"), null);
		week("part");
		assertThat(request("part").end()).isEqualTo(End.part);
		assertThat(request("part").ruleId()).isNull();
	}

	@Test
	void anAnswerAfter61SecondsEndsTheRequestAsSlowAndIsNotTriedAgain() {
		Sinks.One<Reply> late = Sinks.one();
		this.world.ai = task -> late.asMono();
		week("r");
		pass(Duration.ofSeconds(59));
		assertThat(overview().running()).hasSize(1);

		pass(Duration.ofSeconds(2));
		late.tryEmitValue(reply(answer(THU, "ERER")));

		assertThat(shown()).isEqualTo(End.slow);
		assertThat(request("r").made()).isEqualTo(new Made("asked-model", 61, 0, 0));
		assertThat(this.world.tasks).hasSize(1);
		assertThat(this.world.planRecords).isEmpty();
	}

	@Test
	void aRequestOfMoreThanFiveMinutesEndsAsSlow() {
		Sinks.One<Reply> last = Sinks.one();
		this.world.ai = task -> this.world.tasks.size() < 4 ? Mono.fromSupplier(() -> {
			this.world.now = this.world.now.plusSeconds(99);
			return reply(null);
		}) : last.asMono();
		week("r");
		assertThat(overview().running()).hasSize(1);

		this.world.now = this.world.now.plusSeconds(4);
		last.tryEmitValue(reply(answer(THU, "ERER")));

		assertThat(this.world.planRecords).as("its writer can save nothing more").isEmpty();
		assertThat(shown()).isEqualTo(End.slow);
		assertThat(request("r").end()).isEqualTo(End.slow);
	}

	@Test
	void aProviderErrorEndsTheRequestAsSilentAndIsNotTriedAgain() {
		this.world.ai = task -> Mono.error(new PlanAi.NoAnswer());
		week("r");

		assertThat(shown()).isEqualTo(End.silent);
		assertThat(this.world.tasks).hasSize(1);

		answers(answer(THU, "ERER"));
		week("again");
		assertThat(request("again").end()).isEqualTo(End.written);
		assertThat(overview().outcomes()).as("until the next request of its kind").isEmpty();
	}

	@Test
	void twoDevicesThatAskForAWeekGetTheOneRequestAndADayRunsBesideIt() {
		Asking first = week("one");
		Asking second = ask("two", "week", "next");

		assertThat(second.there()).isTrue();
		assertThat(second.request()).isEqualTo(first.request());
		assertThat(ask("three", "day", null).there()).isFalse();
		assertThat(this.world.requestRecords).extracting(PlanRequest::id).containsExactly("one", "three");
		assertThat(this.world.tasks).hasSize(2);
		assertThat(overview().running()).extracting(PlanRequest::kind).containsExactly(PlanKind.week, PlanKind.day);
	}

	@Test
	void theSameIdSentAgainAsksOnceAlsoAfterItEnded() {
		answers(answer(THU, "ERER"));
		week("r");

		assertThat(week("r").there()).isTrue();
		assertThat(this.world.tasks).hasSize(1);
		assertThatThrownBy(() -> ask("r", "day", null)).isInstanceOf(Refused.class);
	}

	@Test
	void ae25ARestartEndsARunningRequestAndTheOwnerCanAskAgainAtOnce() {
		Sinks.One<Reply> late = Sinks.one();
		this.world.ai = task -> late.asMono();
		week("r");
		this.world.now = this.world.now.plusSeconds(20);
		this.world.restart();

		assertThat(this.world.requests.all().block()).extracting(PlanRequest::end).containsExactly(End.restart);
		assertThat(request("r").end()).as("saved").isEqualTo(End.restart);
		assertThat(shown()).isEqualTo(End.restart);

		answers(answer(THU, "ERER"));
		assertThat(week("again").there()).isFalse();
		assertThat(request("again").end()).isEqualTo(End.written);
	}

	@Test
	void anAskRightAfterARestartDoesNotWaitForTheStartUp() {
		week("r");
		this.world.now = this.world.now.plusSeconds(20);
		this.world.restart();

		assertThat(week("again").there()).isFalse();
		assertThat(request("r").end()).isEqualTo(End.restart);
	}

	@Test
	void whenTheEndCannotBeSavedTheStateSaysSlowAfterFiveMinutesAndANewRequestStarts() {
		boolean[] broken = { false };
		World failing = new World(null, null, new RequestStore() {

			@Override
			public Mono<Void> save(PlanRequest request) {
				return broken[0] && !request.running() ? Mono.error(new IllegalStateException("no database"))
						: PlanWriterTest.this.world.requestStore.save(request);
			}

			@Override
			public Flux<PlanRequest> all() {
				return PlanWriterTest.this.world.requestStore.all();
			}

		}, null);
		failing.now = at(THU, "12:00");
		failing.named.add(goal("goal-1", "Bench press"));
		failing.ai = task -> Mono.error(new PlanAi.NoAnswer());
		broken[0] = true;
		failing.writer.ask(new PlanAsk("r", "week", "now"), OWNER).block();
		assertThat(failing.overview.overview().block().running()).hasSize(1);

		failing.now = failing.now.plus(Duration.ofMinutes(5));
		assertThat(failing.overview.overview().block()).satisfies(all -> {
			assertThat(all.running()).isEmpty();
			assertThat(all.outcomes()).singleElement()
				.satisfies(outcome -> assertThat(outcome.request().end()).isEqualTo(End.slow));
		});

		broken[0] = false;
		failing.ai = task -> Mono.just(reply(answer(THU, "ERER")));
		assertThat(failing.writer.ask(new PlanAsk("again", "week", "now"), OWNER).block().there()).isFalse();
		assertThat(request("r").end()).isEqualTo(End.slow);
		assertThat(request("again").end()).isEqualTo(End.written);
	}

	@Test
	void aSavedPlanShowsAlsoWhenTheEndOfItsRequestCouldNotBeSaved() {
		RequestStore store = new RequestStore() {

			@Override
			public Mono<Void> save(PlanRequest request) {
				return request.running() ? PlanWriterTest.this.world.requestStore.save(request)
						: Mono.error(new IllegalStateException("no database"));
			}

			@Override
			public Flux<PlanRequest> all() {
				return PlanWriterTest.this.world.requestStore.all();
			}

		};
		World failing = new World(null, null, store, null);
		failing.now = at(THU, "12:00");
		failing.named.add(goal("goal-1", "Bench press"));
		failing.ai = task -> Mono.just(reply(answer(THU, "ERER")));
		failing.writer.ask(new PlanAsk("r", "week", "now"), OWNER).block();

		for (Duration later : List.of(Duration.ZERO, Duration.ofMinutes(6))) {
			failing.now = failing.now.plus(later);
			assertThat(failing.overview.overview().block()).satisfies(all -> {
				assertThat(all.waiting()).hasSize(1);
				assertThat(all.running()).isEmpty();
				assertThat(all.outcomes()).isEmpty();
			});
		}
	}

	private void aHardSessionIsConfirmedForToday() {
		this.world.confirm("week", PlanKind.week,
				List.of(day(THU, session("18:00", "Intervals", 60, "hard")), day(FRI), day(SAT), day(SUN)));
	}

	@Test
	void aDayPlanThatDiffersIsSavedWithItsReasonAndIsNotCompleteWithoutIt() {
		aHardSessionIsConfirmedForToday();
		answers(answer(THU, "R"), new Answer(List.of(planned(THU)), "You slept 5 hours."));

		ask("d", "day", null);

		assertThat(this.world.tasks.getFirst()).contains("A plan is confirmed for this day.");
		assertThat(this.world.tasks.getLast()).contains("was not complete");
		TrainingPlanVersion proposed = this.world.planRecords.getLast();
		assertThat(proposed.planId()).isEqualTo("d");
		assertThat(proposed.days().on(THU)).isEmpty();
		assertThat(overview().waiting()).singleElement()
			.satisfies(plan -> assertThat(plan.about().written().reason()).isEqualTo("You slept 5 hours."));
	}

	@Test
	void aDayPlanThatDoesNotDifferHasNoReason() {
		aHardSessionIsConfirmedForToday();
		answers(new Answer(answer(THU, "H").days(), "Nothing changes."));

		ask("d", "day", null);

		assertThat(this.world.planRecords.getLast().written().reason()).isNull();
	}

	private void anEraseWhileAnAnswerIsAwaited(Part asked) {
		Sinks.One<Reply> late = Sinks.one();
		this.world.ai = task -> late.asMono();
		week("r");
		PlanEraseSteps steps = new PlanEraseSteps(this.world.requests);

		steps.beforeErase(asked).block();
		assertThat(request("r").end()).isEqualTo(End.erased);
		List<PlanRequest> aside = List.copyOf(this.world.requestRecords);
		this.world.requestRecords.clear();
		assertThat(overview().running()).isEmpty();

		this.world.requestRecords.addAll(aside);
		steps.afterUndo(this.world.now).block();
		late.tryEmitValue(reply(answer(THU, "ERER")));

		assertThat(this.world.planRecords).isEmpty();
		assertThat(request("r").end()).isEqualTo(End.erased);
		assertThat(overview().outcomes()).isEmpty();
	}

	@Test
	void anEraseOfPlansEndsTheRequestAndTheLateAnswerSavesNothingAlsoAfterAnUndo() {
		assertThat(new PlanEraseSteps(this.world.requests).part()).isEqualTo(Part.plans);
		assertThat(Part.all.covers(Part.plans)).isTrue();
		anEraseWhileAnAnswerIsAwaited(Part.plans);
	}

	@Test
	void anEraseOfEverythingEndsTheRequestToo() {
		anEraseWhileAnAnswerIsAwaited(Part.all);
	}

	@Test
	void aLateAnswerAfterTheRequestsWereErasedSavesNothing() {
		Sinks.One<Reply> late = Sinks.one();
		this.world.ai = task -> late.asMono();
		week("r");
		new PlanEraseSteps(this.world.requests).beforeErase(Part.plans).block();
		this.world.requestRecords.clear();

		late.tryEmitValue(reply(answer(THU, "ERER")));

		assertThat(this.world.planRecords).isEmpty();
		assertThat(this.world.requestRecords).isEmpty();
	}

	@Test
	void aPlanWrittenAt19HoldsTheMorningSessionAndAsksForNoneBefore19() {
		this.world.now = at(THU, "06:00");
		List<DayDraft> morning = List.of(day(THU, session("07:00", "Morning run", 40, "easy")), day(FRI), day(SAT), day(SUN));
		this.world.confirm("old", PlanKind.week, morning);
		this.world.now = at(THU, "19:00");
		PlannedDay evening = planned(THU, of("19:00", Effort.easy, "goal-1"));
		PlannedDay early = planned(THU, of("18:59", Effort.easy, "goal-1"));
		List<PlannedDay> rest = List.of(planned(FRI), planned(SAT), planned(SUN));
		answers(week(early, rest), week(evening, rest));

		week("r");

		assertThat(this.world.tasks.getFirst()).contains("Today no session may start before 19:00.",
				"07:00 Morning run, 40 min, easy. Beside them today takes at most 2 more.");
		assertThat(this.world.tasks).hasSize(2);
		assertThat(this.world.planRecords.getLast().days().on(THU)).extracting(PlannedSession::start)
			.containsExactly(LocalTime.of(7, 0), LocalTime.of(19, 0));
	}

	private static Answer week(PlannedDay today, List<PlannedDay> rest) {
		List<PlannedDay> days = new ArrayList<>(List.of(today));
		days.addAll(rest);
		return new Answer(days, null);
	}

	@Test
	void theFirstStartIsTheNextFullMinuteAndNoneIsLeftJustBeforeMidnight() {
		this.world.now = at(THU, "12:00").plusSeconds(30);
		ask("d", "day", null);
		assertThat(this.world.tasks.getLast()).contains("Today no session may start before 12:01.");

		this.world.now = at(FRI, "23:59").plusSeconds(30);
		ask("e", "day", null);
		assertThat(this.world.tasks.getLast()).contains("Today takes no session any more.");
	}

	@Test
	void aDayPlanAnsweredAfterMidnightIsTooLate() {
		Sinks.One<Reply> late = Sinks.one();
		this.world.ai = task -> late.asMono();
		this.world.now = at(THU, "23:59");
		ask("d", "day", null);

		this.world.now = at(FRI, "00:00").plusSeconds(10);
		late.tryEmitValue(reply(answer(THU, "R")));

		assertThat(request("d").end()).isEqualTo(End.slow);
		assertThat(this.world.planRecords).isEmpty();
	}

	@Test
	void aGoalRemovedWhileThePlanIsWrittenMakesTheAnswerNotComplete() {
		this.world.named.add(goal("goal-2", "Lighter"));
		this.world.ai = task -> {
			this.world.named.removeIf(named -> named.aim().id().equals("goal-2"));
			String aim = this.world.tasks.size() == 1 ? "goal-2" : "goal-1";
			return Mono.just(reply(week(planned(THU, of("18:00", Effort.easy, aim)),
					List.of(planned(FRI), planned(SAT), planned(SUN)))));
		};

		week("r");

		assertThat(this.world.tasks).hasSize(2);
		assertThat(request("r").made().answers()).isEqualTo(2);
		assertThat(this.world.planRecords.getLast().days().on(THU)).extracting(PlannedSession::aim).containsExactly(GOAL);
	}

	@Test
	void aRuleMadeWhileThePlanIsWrittenHoldsForItToo() {
		Sinks.One<Reply> first = Sinks.one();
		this.world.ai = task -> this.world.tasks.size() == 1 ? first.asMono() : Mono.just(reply(answer(THU, "HRHR")));
		week("r");

		this.world.rule("hard", NO_TWO_HARD);
		first.tryEmitValue(reply(answer(THU, "HHRR")));

		assertThat(this.world.tasks).hasSize(2);
		assertThat(this.world.planRecords.getLast().rules()).hasSize(1);
	}

	@Test
	void withoutAGoalOrHabitThatMayBeSentNoPlanIsAskedFor() {
		this.world.named.clear();
		assertThatThrownBy(() -> week("r")).isInstanceOfSatisfying(NoAim.class,
				none -> assertThat(none.hidden()).isFalse());
		this.world.hidden = true;
		assertThatThrownBy(() -> week("r")).isInstanceOfSatisfying(NoAim.class,
				none -> assertThat(none.hidden()).isTrue());

		assertThat(this.world.requestRecords).isEmpty();
		assertThat(this.world.tasks).isEmpty();
	}

	@Test
	void whatCannotBeAskedIsRefusedByItsField() {
		assertThatThrownBy(() -> ask("r", "month", null)).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo("kind"));
		assertThatThrownBy(() -> ask("r", "week", "last")).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo("week"));
		assertThatThrownBy(() -> ask("no id", "day", null)).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo("id"));
	}

	@Test
	void theWaitingPlanOfTheKindGoesWithANewRequest() {
		answers(answer(THU, "ERER"));
		week("r");
		this.world.ai = task -> Mono.never();

		week("again");

		assertThat(overview().waiting()).isEmpty();
		assertThat(overview().running()).hasSize(1);
	}

	@Test
	void theLogHoldsNumbersAndARuleTypeOnly() {
		this.world.rule("hard", NO_TWO_HARD);
		answers(answer(THU, "ERER"));
		week("full");
		this.world.now = this.world.now.plusSeconds(1);
		answers(answer(THU, "HHRR"), answer(THU, "HHRR"), answer(THU, "HHRR"), answer(THU, "HHRR"));
		week("rule");
		this.world.now = this.world.now.plusSeconds(1);
		this.world.ai = task -> Mono.error(new IllegalStateException("Bench press secret"));
		week("provider");

		assertThat(this.logged.list).filteredOn(event -> event.getLevel().isGreaterOrEqual(Level.INFO))
			.extracting(ILoggingEvent::getFormattedMessage)
			.containsExactly("Plan: 0 ms, 1000 tokens, 1 answers, failed rule none",
					"Plan: 0 ms, 4000 tokens, 4 answers, failed rule hard",
					"Plan: 0 ms, 0 tokens, 0 answers, failed rule none");
	}

	@Test
	void aClockThatStandsStillStillOrdersRequestsAndPlans() {
		answers(answer(THU, "ERER"), answer(THU, "RERE"));
		week("one");
		week("two");

		assertThat(request("two").askedAt()).isAfter(this.world.planRecords.getFirst().savedAt());
		assertThat(overview().waiting()).singleElement()
			.satisfies(plan -> assertThat(plan.about().last().planId()).isEqualTo("two"));
	}

}
