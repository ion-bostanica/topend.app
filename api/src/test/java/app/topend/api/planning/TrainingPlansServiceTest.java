package app.topend.api.planning;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import app.topend.api.device.Refused;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayTarget.DayTypeSource;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.planning.adapter.in.nutrition.PlannedDayTypes;
import app.topend.api.planning.application.port.in.BreaksRules;
import app.topend.api.planning.application.port.in.Changed;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.DayDraft.AimDraft;
import app.topend.api.planning.application.port.in.DayDraft.SessionDraft;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.PlanDraft;
import app.topend.api.planning.application.port.in.Unknown;
import app.topend.api.planning.domain.Broken;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.Overridden;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.Rule;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static app.topend.api.planning.World.FRI;
import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.OWNER;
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
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

/** Plans are proposed, confirmed, changed, rejected and removed, each as a version of its own. */
class TrainingPlansServiceTest {

	private final World world = new World();

	private Map<LocalDate, DayTarget> targets() {
		ProfileStore profiles = Mockito.mock(ProfileStore.class);
		BDDMockito.given(profiles.latest())
			.willReturn(Mono.just(new Profile("p", 180, LocalDate.of(1996, 6, 1), Profile.Sex.male, 80, MON, "Europe/Berlin",
					OWNER, at(MON, "00:00"))));
		SettingsStore settings = Mockito.mock(SettingsStore.class);
		BDDMockito.given(settings.history()).willReturn(Flux.empty());
		return new TargetsService(profiles, settings, (from, to) -> Mono.just(Map.of()),
				(from, to) -> Mono.just(Map.of()), new PlannedDayTypes(this.world.planStore),
				Clock.fixed(this.world.now, ZoneOffset.UTC))
			.targets(MON, SUN)
			.flatMapIterable(list -> list)
			.collectMap(DayTarget::date)
			.block();
	}

	private String sources() {
		Map<LocalDate, DayTarget> targets = targets();
		StringBuilder sources = new StringBuilder();
		MON.datesUntil(SUN.plusDays(1)).forEach(date -> {
			DayTarget day = targets.get(date);
			String type = day.dayType().name().substring(0, 1);
			sources.append(day.dayTypeSource() == DayTypeSource.plan ? type.toUpperCase() : type);
		});
		return sources.toString();
	}

	@Test
	void ae22AConfirmedDayPlanChangesTodayInTheWeekAndNoDayBefore() {
		this.world.confirm("week", PlanKind.week, days(MON, "EREHRER"));
		this.world.now = at(THU, "08:00");
		assertThat(sources()).isEqualTo("EREHRER");
		Map<LocalDate, DayTarget> before = targets();

		this.world.propose("day", PlanKind.day, days(THU, "E"));
		assertThat(sources()).as("a proposal sets nothing").isEqualTo("EREHRER");
		this.world.save("day", "day-2", "confirm", null).block();

		assertThat(this.world.types()).containsEntry(THU, "easy").hasSize(7);
		assertThat(sources()).isEqualTo("EREERER");
		assertThat(targets().get(WED)).isEqualTo(before.get(WED));
		assertThat(targets().get(THU).plannedActivityKcal()).isEqualTo(300);
	}

	@Test
	void ae23ARemovalOnWednesdayLeavesMondayAndTuesday() {
		this.world.confirm("week", PlanKind.week, days(MON, "RHRHRHR"));
		this.world.now = at(WED, "10:00");
		Map<LocalDate, DayTarget> before = targets();

		this.world.save("week", "week-3", "remove", null).block();

		assertThat(this.world.types()).containsOnlyKeys(MON, TUE);
		assertThat(sources()).isEqualTo("RHherhr");
		assertThat(targets().get(MON)).isEqualTo(before.get(MON));
		assertThat(targets().get(TUE)).isEqualTo(before.get(TUE));
		assertThat(this.world.last().days().dates()).containsExactly(WED, THU, FRI, SAT, SUN);
		assertThatThrownBy(() -> this.world.save("week", "week-4", "remove", null).block())
			.isInstanceOf(Unknown.class);
		assertThatThrownBy(() -> this.world.save("week", "week-4", "change", days(FRI, "E")).block())
			.isInstanceOf(Unknown.class);
	}

	@Test
	void ae24ABrokenRuleIsNamedAndConfirmedAndKeptWithItsTime() {
		this.world.rule("nights", World.NO_NIGHTS);
		this.world.propose("week", PlanKind.week, days(MON, "ERERERR"));
		List<DayDraft> late = List.of(day(FRI, session("21:30", "Run", 40, "easy")));

		assertThat(this.world.plans.check(late).block()).singleElement().satisfies(broken -> {
			assertThat(broken.rule().id()).isEqualTo("nights");
			assertThat(broken.why()).contains("Friday 8 January", "21:30");
		});
		assertThatThrownBy(() -> this.world.save("week", "week-2", "confirm", late).block())
			.isInstanceOfSatisfying(BreaksRules.class, breaks -> assertThat(breaks.broken()).extracting(Broken::rule)
				.extracting(Rule::id)
				.containsExactly("nights"));
		assertThat(this.world.planRecords).hasSize(1);

		this.world.save("week", "week-2", "confirm", late, "nights").block();
		assertThat(this.world.last().overridden()).containsExactly(new Overridden("nights", this.world.last().savedAt()));
		assertThat(this.world.last().days().dates()).hasSize(7);

		Overridden first = this.world.last().overridden().getFirst();
		this.world.now = at(TUE, "09:00");
		this.world.save("week", "week-3", "change", days(SAT, "E")).block();
		assertThat(this.world.last().overridden()).containsExactly(first);
		assertThat(this.world.last().days().dates()).containsExactly(SAT);
		this.world.save("week", "week-4", "remove", List.of(day(SUN))).block();
		assertThat(this.world.last().overridden()).containsExactly(first);
		this.world.save("week", "week-5", "change", days(FRI, "E")).block();
		assertThat(this.world.last().overridden()).isEmpty();
	}

	@Test
	void aSavedPlanKeepsTheRulesAsTheyWereWhenChecked() {
		this.world.rule("most", new RuleDraft("most", null, null, 5, null, null, null));
		this.world.rule("text", new RuleDraft("text", null, null, null, null, null, "Long runs on Saturday"));
		this.world.rules.order(List.of("text", "most"), OWNER).block();
		this.world.confirm("week", PlanKind.week, days(MON, "ERERERR"));
		TrainingPlanVersion saved = this.world.last();

		this.world.rules.change("most", "most-2", "most-1", new RuleDraft("most", null, null, 1, null, null, null), OWNER)
			.block();
		this.world.rules.remove("text", "text-2", "text-1", OWNER).block();

		assertThat(this.world.last()).isEqualTo(saved);
		assertThat(saved.rules()).extracting(KeptRule::versionId, KeptRule::words, KeptRule::checked)
			.containsExactly(tuple("text-1", "Long runs on Saturday", false),
					tuple("most-1", "At most 5 sessions a week", true));
	}

	@Test
	void aWeekConfirmedOnWednesdayReplacesTheDaysFromThenOn() {
		this.world.confirm("old", PlanKind.week, days(MON, "HEHEHEH"));
		this.world.now = at(WED, "10:00");
		this.world.confirm("new", PlanKind.week, days(WED, "RRRRR"));

		assertThat(sources()).isEqualTo("HERRRRR");
		assertThat(this.world.planRecords).extracting(TrainingPlanVersion::planId, TrainingPlanVersion::action)
			.contains(tuple("old", Action.confirm));
		assertThatThrownBy(() -> this.world.save("old", "old-3", "remove", null).block())
			.as("the old plan has no day left to remove")
			.isInstanceOf(Unknown.class);
		assertThat(this.world.types()).hasSize(7);
	}

	@Test
	void aChangeLeavesTheDaysThatAreOver() {
		this.world.confirm("week", PlanKind.week, days(MON, "HEHEHEH"));
		this.world.now = at(THU, "10:00");

		this.world.save("week", "week-3", "change", days(MON, "RRRREER")).block();

		assertThat(sources()).isEqualTo("HEHREER");
		assertThat(this.world.last().days().dates()).as("Saturday did not change").containsExactly(THU, FRI, SUN);
	}

	@Test
	void aPlanProposedYesterdayIsEditedAndConfirmedWithoutTheDayThatIsOver() {
		this.world.propose("week", PlanKind.week, days(MON, "EEEEEEE"));
		this.world.now = at(TUE, "08:00");

		this.world.save("week", "week-2", "edit", days(MON, "RR")).block();
		assertThat(this.world.last().days().dates()).hasSize(6).doesNotContain(MON);
		assertThat(this.world.last().days().type(TUE)).isEqualTo(DayType.rest);
		assertThat(this.world.last().after()).isEqualTo("week-1");
		assertThat(this.world.types()).isEmpty();

		this.world.save("week", "week-3", "confirm", null).block();
		assertThat(sources()).isEqualTo("hREEEEE");
		assertThat(this.world.last().written()).isNull();
		assertThat(this.world.last().zone()).isEqualTo("Europe/Berlin");
	}

	@Test
	void theSameIdSentTwiceSavesOnce() {
		this.world.propose("week", PlanKind.week, days(MON, "EEEEEEE"));
		PlanDraft confirm = this.world.draft("week", "week-2", "confirm", null);

		assertThat(this.world.plans.save("week", confirm, OWNER).block().repeated()).isFalse();
		assertThat(this.world.plans.save("week", confirm, OWNER).block().repeated()).isTrue();
		assertThat(this.world.planRecords).hasSize(2);
		refused("id", this.world.plans.save("week",
				new PlanDraft("week-2", "week-1", null, "remove", null, null), OWNER));
	}

	@Test
	void ofTwoDevicesThatAnswerAWeekAtOnceOneIsRefusedWithTheTime() {
		atOnce(world -> world.propose("week", PlanKind.week, days(MON, "EEEEEEE")), "week", "confirm", "week", "reject");
		atOnce(world -> world.confirm("week", PlanKind.week, days(MON, "EEEEEEE")), "week", "change", "week", "remove");
		atOnce(world -> world.confirm("week", PlanKind.week, days(MON, "EEEEEEE")), "week", "change", "week", "change");
	}

	@Test
	void ofTwoDevicesThatSetADayInsideAWeekAtOnceOneIsRefusedWithTheTime() {
		Consumer<World> waiting = world -> {
			world.confirm("week", PlanKind.week, days(MON, "EEEEEEE"));
			world.propose("day", PlanKind.day, days(MON, "R"));
		};
		atOnce(waiting, "day", "confirm", "week", "change");
		atOnce(waiting, "week", "remove", "day", "confirm");
		Consumer<World> confirmed = world -> {
			waiting.accept(world);
			world.save("day", "day-2", "confirm", null).block();
		};
		atOnce(confirmed, "day", "change", "week", "change");
		atOnce(confirmed, "day", "remove", "week", "remove");
	}

	private static void atOnce(Consumer<World> before, String plan, String action, String otherPlan,
			String otherAction) {
		World world = new World();
		before.accept(world);
		int saved = world.planRecords.size();
		PlanDraft phone = world.draft(plan, "phone", action, action.equals("change") ? days(MON, "H") : null);
		PlanDraft laptop = world.draft(otherPlan, "laptop", otherAction,
				otherAction.equals("change") ? days(MON, "H") : null);

		List<Object> answers = Mono
			.zip(world.plans.save(plan, phone, OWNER).cast(Object.class).onErrorResume(Mono::just),
					world.plans.save(otherPlan, laptop, OWNER).cast(Object.class).onErrorResume(Mono::just))
			.map(both -> List.of(both.getT1(), both.getT2()))
			.block();

		assertThat(world.planRecords).hasSize(saved + 1);
		assertThat(answers).filteredOn(Changed.class::isInstance)
			.singleElement()
			.satisfies(changed -> assertThat(((Changed) changed).at()).isEqualTo(world.planRecords.getLast().savedAt()));
	}

	@Test
	void anUnconfirmedPlanIsGoneAfterItsLastDayARejectionAndANewerOneOfItsKind() {
		this.world.propose("week", PlanKind.week, days(MON, "EEEEEEE"));
		this.world.propose("day", PlanKind.day, days(MON, "E"));
		assertThat(waiting()).containsExactly("week", "day");

		this.world.now = at(TUE, "00:00");
		assertThat(waiting()).containsExactly("week");
		assertThatThrownBy(() -> this.world.save("day", "day-2", "confirm", null).block()).isInstanceOf(Unknown.class);

		this.world.propose("newer", PlanKind.week, days(TUE, "RRRRRR"));
		assertThat(waiting()).containsExactly("newer");
		assertThatThrownBy(() -> this.world.save("week", "week-2", "confirm", null).block())
			.isInstanceOfSatisfying(Changed.class,
					changed -> assertThat(changed.at()).isEqualTo(this.world.last().savedAt()));

		this.world.save("newer", "newer-2", "reject", null).block();
		assertThat(waiting()).isEmpty();
		assertThat(this.world.types()).isEmpty();

		this.world.propose("third", PlanKind.week, days(TUE, "RRRRRR"));
		this.world.now = at(TUE, "12:00");
		this.world.ask("asked", PlanKind.week, TUE, SUN);
		assertThat(waiting()).as("a new one was asked for").isEmpty();
		assertThatThrownBy(() -> this.world.save("third", "third-2", "confirm", null).block())
			.isInstanceOfSatisfying(Changed.class, changed -> assertThat(changed.at()).isEqualTo(this.world.now));
	}

	private List<String> waiting() {
		return this.world.plans.plans().block().waiting().stream().map(TrainingPlanVersion::planId).toList();
	}

	@Test
	void whatCannotBeIsRefusedWithItsField() {
		this.world.confirm("week", PlanKind.week, days(MON, "EEEEEER"));

		refused("days", this.world.save("week", "x", "change", null));
		refused("days", this.world.save("week", "x", "change", days(MON, "EEEEEER")));
		refused("days", this.world.save("week", "x", "change", days(SUN.plusDays(1), "E")));
		refused("days", this.world.save("week", "x", "change", List.of(day(FRI), day(FRI))));
		refused("days", this.world.save("week", "x", "remove", days(SUN.plusDays(1), "E")));
		refused("days", this.world.plans.check(null));
		refused("action", this.world.save("week", "x", "propose", null));
		refused("id", this.world.save("week", "not an id", "remove", null));
		assertThatThrownBy(() -> this.world.save("week", "x", "confirm", null).block()).isInstanceOf(Unknown.class);
		assertThatThrownBy(() -> this.world.save("other", "x", "confirm", null).block()).isInstanceOf(Unknown.class);
		SessionDraft run = session("09:00", "Run", 30, "easy");
		refusedSession("sessions", run, run, run, run);
		refusedSession("start", session("9:00", "Run", 30, "easy"));
		refusedSession("minutes", session("23:30", "Run", 31, "easy"));
		refusedSession("minutes", session("09:00", "Run", 0, "easy"));
		refusedSession("kind", session("09:00", " ", 30, "easy"));
		refusedSession("effort", session("09:00", "Run", 30, "fair"));
		refusedSession("aim", new SessionDraft("09:00", "Run", 30, "easy", null, null));
		refusedSession("aim", new SessionDraft("09:00", "Run", 30, "easy", null, new AimDraft("plan", "p")));
		assertThat(this.world.planRecords).hasSize(2);
	}

	private void refusedSession(String code, SessionDraft... sessions) {
		refused(code, this.world.save("week", "x", "change", List.of(day(FRI, sessions))));
	}

	private static void refused(String code, Mono<?> saving) {
		assertThatThrownBy(saving::block)
			.isInstanceOfSatisfying(Refused.class, refused -> assertThat(refused.code()).isEqualTo(code));
	}

}
