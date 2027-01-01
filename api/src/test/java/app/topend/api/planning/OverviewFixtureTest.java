package app.topend.api.planning;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Stream;

import app.topend.api.planning.adapter.in.web.OverviewController;
import app.topend.api.planning.application.port.in.DayDraft;
import app.topend.api.planning.application.port.in.DayDraft.AimDraft;
import app.topend.api.planning.application.port.in.DayDraft.SessionDraft;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Proposal;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.Named;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.Trained;
import app.topend.api.planning.domain.Written;
import app.topend.api.planning.domain.Written.BuiltFrom;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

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
import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@code web/tests/fixtures/plans.json}, which the tests of the app answer from: the real answer of
 * {@code GET /planning} for each state of the drawing that the service tells apart, under the drawing's
 * own name ({@code docs/design/kit/step6/page.js}). A state that is missing there is one of the app
 * alone, such as an open form, and has the answer of the state it is opened from.
 */
class OverviewFixtureTest {

	private static final Path FIXTURE = Path.of("../web/tests/fixtures/plans.json");

	private static final JsonMapper JSON = JsonMapper.shared();

	private static final LocalDate NEXT = MON.plusDays(7);

	private static final AimDraft BENCH = new AimDraft("goal", "bench");

	private static final AimDraft RUN = new AimDraft("goal", "run");

	private static final AimDraft TRAIN = new AimDraft("habit", "train");

	private static final List<Named> NAMED = List.of(goal("bench", "Bench press 80 kg", "typed", "kg"),
			goal("run", "Run 10 km in 50 minutes", "typed", "min"),
			goal("weight", "Body weight 78 kg", "weight", null),
			new Named(new Aim(Aim.Kind.habit, "train"), true, "Train on 4 days of the week", "training", "any",
					"sessions", null, "days", "least", 1.0, 4));

	private static final Trained WALK = new Trained(THU.atTime(6, 45), "walking", 1440L, 1900.0, 118, 98, null, null,
			null, null);

	private static Named goal(String id, String name, String measure, String unit) {
		return new Named(new Aim(Aim.Kind.goal, id), true, name, measure, null, null, unit, null, null, null, null);
	}

	private static SessionDraft session(String start, String kind, int minutes, String effort, AimDraft aim,
			String reason) {
		return new SessionDraft(start, kind, minutes, effort, reason, aim);
	}

	private static SessionDraft intervals(String start) {
		return session(start, "Intervals", 60, "hard", RUN,
				"Two days after Tuesday’s strength session. Short fast parts bring the 10 km time down.");
	}

	private static SessionDraft mobility(String start) {
		return session(start, "Mobility", 20, "easy", TRAIN, "Short and easy, at home.");
	}

	private static SessionDraft easy() {
		return session("18:00", "Run", 40, "easy", RUN, "Easy, and at the same time of day as planned.");
	}

	private static List<DayDraft> week(DayDraft... others) {
		return with(List.of(
				day(MON, session("18:00", "Run", 40, "easy", RUN, "An easy start after a week with little training.")),
				day(TUE, session("18:30", "Strength, upper body", 60, "hard", BENCH,
						"Your last bench press entry was 72.5 kg. This is the first of two heavy sessions before you test it again.")),
				day(WED, session("12:30", "Swim", 30, "easy", TRAIN,
						"Easy on the day after a hard one, inside your lunch break.")),
				day(THU, intervals("18:00")), day(FRI),
				day(SAT, session("09:30", "Long run", 75, "hard", RUN,
						"Your guidance puts the long run on a Saturday. Friday is free before it.")),
				day(SUN)), others);
	}

	private static List<DayDraft> rest(DayDraft... others) {
		return with(List.of(
				day(THU, session("18:00", "Run", 40, "easy", RUN, "You slept 5:10 h, so today stays easy.")), day(FRI),
				day(SAT, session("09:30", "Long run", 80, "hard", RUN,
						"The one long run of the week, with a free day before and after it.")),
				day(SUN)), others);
	}

	private static List<DayDraft> ahead() {
		return List.of(day(NEXT),
				day(NEXT.plusDays(1), session("18:30", "Strength, upper body", 60, "hard", BENCH,
						"Seven days after the last heavy session, with a free day before it.")),
				day(NEXT.plusDays(2), session("07:15", "Run", 40, "easy", RUN,
						"Easy between two hard days, before breakfast: your fasting window ends at 12:00.")),
				day(NEXT.plusDays(3), session("18:00", "Intervals", 55, "hard", RUN,
						"You have trained on most Thursdays of the last four weeks.")),
				day(NEXT.plusDays(4)),
				day(NEXT.plusDays(5), session("09:30", "Long run", 85, "hard", RUN,
						"Ten minutes longer than the last one. Friday and Sunday are free."), mobility("17:00")),
				day(NEXT.plusDays(6)));
	}

	private static List<DayDraft> with(List<DayDraft> days, DayDraft... others) {
		return days.stream()
			.map(day -> Stream.of(others).filter(other -> other.date().equals(day.date())).findFirst().orElse(day))
			.toList();
	}

	/** One state, from the owner's rules and three days of training on. */
	private static final class State {

		private final World world = new World();

		State() {
			this.world.named.addAll(NAMED);
			on(MON.minusDays(1), "18:00");
			this.world.rule("r1", World.NO_TWO_HARD);
			this.world.rule("r2", new RuleDraft("rest", 2, List.of("SUNDAY"), null, null, null, null));
			this.world.rule("r5", text("Long runs on Saturday when the weather allows"));
			this.world.rule("r3", new RuleDraft("most", null, null, 5, null, null, null));
			this.world.rule("r4", new RuleDraft("window", null,
					List.of("MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"), null, "21:00", "07:00", null));
			this.world.rule("r6", text("Keep Wednesday short. I work late"));
			this.world.watched(MON, true,
					new Trained(MON.atTime(18, 12), "running", 2520L, 7100.0, 438, 141, null, 88.0, null, null));
			this.world.watched(TUE, true,
					new Trained(TUE.atTime(18, 36), "strength_training", 3480L, null, 486, 126, null, 96.0, null, null));
			this.world.watched(WED, true);
			this.world.watched(THU, false);
		}

		private static RuleDraft text(String text) {
			return new RuleDraft("text", null, null, null, null, null, text);
		}

		void on(LocalDate date, String time) {
			this.world.now = at(date, time);
		}

		void ask(PlanKind kind, LocalDate first, LocalDate last) {
			this.world.ask("ask-" + kind + "-" + first, kind, first, last);
		}

		void fail(PlanKind kind, LocalDate first, LocalDate last, End end, String rule) {
			on(THU, "07:15");
			ask(kind, first, last);
			PlanRequest asked = this.world.requestRecords.getLast();
			on(THU, "07:20");
			this.world.requestStore.save(new PlanRequest(asked.id(), kind, first, last, asked.askedOn(), asked.zone(),
					asked.askedAt(), end, rule, null, null, OWNER, this.world.now)).block();
		}

		void write(String id, PlanKind kind, List<DayDraft> days, String reason, int seconds, int answers) {
			List<LocalDate> dates = days.stream().map(DayDraft::date).toList();
			ask(kind, dates.getFirst(), dates.getLast());
			PlanRequest asked = this.world.requestRecords.getLast();
			this.world.now = this.world.now.plusSeconds(seconds);
			Written written = new Written(reason,
					List.of(new BuiltFrom("goals", 0, 3), new BuiltFrom("habits", 0, 1), new BuiltFrom("weighIns", 28, 9),
							new BuiltFrom("nights", 14, 13), new BuiltFrom("activities", 28, 11),
							new BuiltFrom("food", 14, 13), new BuiltFrom("dayTypes", 0, 7),
							new BuiltFrom("fastingWindows", 0, 1), new BuiltFrom("rules", 0, 6),
							new BuiltFrom("confirmed", 0, 7)),
					NAMED.stream().map(Named::aim).toList(), new Made("claude-sonnet-5-6", seconds, 5200, answers));
			this.world.plans.propose(new Proposal(id + "-1", id, kind, DayDraft.days(days), written), OWNER).block();
			Instant now = this.world.now;
			this.world.requestStore.save(new PlanRequest(asked.id(), kind, asked.first(), asked.last(), asked.askedOn(),
					asked.zone(), asked.askedAt(), End.written, null, id, written.made(), OWNER, now)).block();
		}

		void save(String plan, int version, String action, List<DayDraft> days, String... broken) {
			this.world.save(plan, plan + "-" + version, action, days, broken).block();
		}

		void confirmedWeek(List<DayDraft> days, String... broken) {
			on(MON.minusDays(1), "19:03");
			write("week", PlanKind.week, days, null, 64, 1);
			on(MON.minusDays(1), "19:05");
			save("week", 2, "confirm", null, broken);
			on(THU, "07:20");
		}

		void confirmedNext() {
			on(THU, "07:09");
			write("next", PlanKind.week, ahead(), null, 112, 2);
			on(THU, "07:12");
			save("next", 2, "confirm", null);
			on(THU, "07:20");
		}

		void proposed(List<DayDraft> days) {
			on(THU, "07:18");
			boolean next = days.getFirst().date().equals(NEXT);
			write("proposal", PlanKind.week, days, null, next ? 112 : 38, next ? 2 : 1);
			on(THU, "07:20");
		}

		void day(String reason, SessionDraft... sessions) {
			on(THU, "07:19");
			write("day", PlanKind.day, List.of(World.day(THU, sessions)), reason, 24, 1);
			on(THU, "07:20");
		}

		void easyDay() {
			day("You slept 5:10 h and your recovery is below your usual range.", easy());
		}

		JsonNode answer() {
			return JSON.readTree(WebTestClient.bindToController(new OverviewController(this.world.overview))
				.build()
				.get()
				.uri("/planning")
				.exchange()
				.expectStatus()
				.isOk()
				.expectBody()
				.returnResult()
				.getResponseBody());
		}

	}

	private static Map<String, Consumer<State>> states() {
		Map<String, Consumer<State>> states = new LinkedHashMap<>();
		Consumer<State> today = state -> state.on(THU, "07:20");
		Consumer<State> week = state -> state.confirmedWeek(week());
		states.put("week-none", today);
		states.put("week-noaim", today.andThen(state -> state.world.named.clear()));
		states.put("week-careonly", today.andThen(state -> {
			state.world.named.clear();
			state.world.hidden = true;
		}));
		states.put("week", week);
		states.put("week-nowatch", week.andThen(state -> state.world.watched(WED, false)));
		states.put("week-notoday", week.andThen(state -> state.save("week", 3, "remove", List.of(day(THU)))));
		states.put("week-gone", week.andThen(state -> state.world.named.removeFirst()));
		states.put("week-over", week.andThen(OverviewFixtureTest::changedAgainstTwoRules));
		states.put("week-next", week.andThen(State::confirmedNext));
		states.put("removed", week.andThen(state -> state.save("week", 3, "remove", null)));
		states.put("clash", week.andThen(state -> {
			state.on(THU, "07:12");
			state.save("week", 3, "change", List.of(rest().getFirst()));
			state.on(THU, "07:20");
		}));
		states.put("writing", today.andThen(state -> state.ask(PlanKind.week, THU, SUN)));
		states.put("writing-back", week.andThen(state -> {
			state.on(THU, "07:17");
			state.ask(PlanKind.week, NEXT, NEXT.plusDays(6));
			state.on(THU, "07:20");
		}));
		states.put("proposal", week.andThen(state -> state.proposed(ahead())));
		states.put("proposal-replaces", week.andThen(state -> state.proposed(rest())));
		states.put("proposal-first", state -> state.proposed(rest()));
		states.put("proposal-planned", state -> {
			state.confirmedWeek(week(day(THU, intervals("07:00"))));
			state.proposed(rest(day(THU, intervals("07:00"))));
		});
		states.put("edit-breaks", week.andThen(state -> {
			state.proposed(ahead());
			state.save("proposal", 2, "edit",
					List.of(day(NEXT.plusDays(3), session("21:30", "Intervals", 55, "hard", RUN, null))));
		}));
		Map<String, End> ends = Map.of("no-rule", End.rule, "no-part", End.part, "no-answer", End.silent, "no-slow",
				End.slow, "no-restart", End.restart);
		for (String name : List.of("no-rule", "no-part", "no-answer", "no-slow", "no-restart")) {
			End end = ends.get(name);
			states.put(name, week.andThen(state -> state.fail(PlanKind.week, NEXT, NEXT.plusDays(6), end,
					end == End.rule ? "r2" : null)));
		}
		states.put("today-rest", state -> state.confirmedWeek(week(day(THU))));
		states.put("today-recorded", week.andThen(state -> state.world.watched(THU, false, WALK)));
		states.put("day-writing", week.andThen(state -> state.ask(PlanKind.day, THU, THU)));
		states.put("day", week.andThen(State::easyDay));
		states.put("day-keeps", week.andThen(state -> state.day(null, intervals("18:00"))));
		states.put("day-noweek",
				state -> state.day(null, session("18:00", "Intervals", 60, "hard", RUN,
						"You slept as usual and have not trained since Tuesday.")));
		states.put("day-rest", state -> {
			state.confirmedWeek(week(day(THU)));
			state.day(null);
		});
		states.put("day-planned", state -> {
			state.confirmedWeek(week(day(WED), day(THU, intervals("07:00"))));
			state.day("You slept 5:10 h and the hard session is already planned, so only a short, easy session is added.",
					intervals("07:00"), mobility("18:00"));
		});
		states.put("day-breaks", week.andThen(State::easyDay)
			.andThen(state -> state.save("day", 2, "edit",
					List.of(day(THU, session("21:30", "Run", 40, "easy", RUN, null))))));
		states.put("day-confirmed", week.andThen(State::easyDay)
			.andThen(state -> state.save("day", 2, "confirm", null)));
		states.put("day-clash", week.andThen(state -> {
			state.on(THU, "07:10");
			state.write("day", PlanKind.day, List.of(day(THU, easy())),
					"You slept 5:10 h and your recovery is below your usual range.", 24, 1);
			state.on(THU, "07:12");
			state.save("day", 2, "confirm", List.of(day(THU, session("17:00", "Run", 40, "easy", RUN, null))));
			state.on(THU, "07:20");
		}));
		states.put("day-norule",
				week.andThen(state -> state.fail(PlanKind.day, THU, THU, End.rule, "r1")));
		states.put("day-noanswer",
				week.andThen(state -> state.fail(PlanKind.day, THU, THU, End.silent, null)));
		return states;
	}

	private static void changedAgainstTwoRules(State state) {
		state.on(WED, "19:40");
		state.save("week", 3, "change", List.of(day(THU, session("21:15", "Intervals", 60, "hard", RUN, null)),
				day(SAT, week().get(5).sessions().getFirst(), session("19:00", "Swim", 30, "easy", TRAIN, null))),
				"r3", "r4");
		state.on(THU, "07:20");
	}

	@Test
	void theAnswersAreThoseOfTheFixture() throws IOException {
		ObjectNode answers = JSON.createObjectNode();
		states().forEach((name, records) -> {
			State state = new State();
			records.accept(state);
			answers.set(name, state.answer());
		});

		JsonNode fixture = JSON.readTree(Files.readString(FIXTURE));
		assertThat(new ArrayList<>(answers.propertyNames())).isEqualTo(new ArrayList<>(fixture.propertyNames()));
		answers.propertyNames()
			.forEach(name -> assertThat(answers.get(name)).as(name + " " + answers.get(name).toPrettyString())
				.isEqualTo(fixture.get(name)));
	}

}
