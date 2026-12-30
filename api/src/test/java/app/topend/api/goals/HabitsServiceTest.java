package app.topend.api.goals;

import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import app.topend.api.goals.application.HabitsService;
import app.topend.api.goals.domain.Condition;
import app.topend.api.goals.domain.Entry;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.Tick;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import reactor.core.publisher.Mono;

import static app.topend.api.goals.GoalsServiceTest.NOW;
import static app.topend.api.goals.GoalsServiceTest.OWNER;
import static app.topend.api.goals.GoalsServiceTest.TODAY;
import static app.topend.api.goals.GoalsServiceTest.refused;
import static org.assertj.core.api.Assertions.assertThat;

class HabitsServiceTest {

	/** The Monday of the week of {@code TODAY}. */
	static final LocalDate MONDAY = LocalDate.of(2026, 12, 28);

	private final InMemoryRecordStore<HabitVersion> versions = InMemoryRecordStore.ofVersions();

	private final InMemoryRecordStore<Tick> ticks = InMemoryRecordStore.ofEntries();

	private final InMemoryRecordStore<Session> sessions = InMemoryRecordStore.ofEntries();

	private Instant now = NOW;

	private final HabitsService service = new HabitsService(this.versions, this.ticks, this.sessions,
			new InMemoryOrderStore(), () -> Mono.just(ZoneId.of("Europe/Berlin")),
			((InstantSource) () -> this.now).withZone(ZoneOffset.UTC));

	static HabitDraft protein(double least, LocalDate from) {
		return new HabitDraft("protein", null, null, null, null, from, "days", "least", least, 5.0);
	}

	static HabitDraft byHand(String text) {
		return new HabitDraft("tick", null, null, null, text, null, null, null, null, 6.0);
	}

	static HabitDraft yoga(String how) {
		return new HabitDraft("training", "yoga", how, null, null, null, "week", "least", 3.0, null);
	}

	static EntryDraft tick(String id, String after, LocalDate date, boolean removed) {
		return new EntryDraft(id, after, null, date, null, null, null, removed, 0L);
	}

	static EntryDraft session(String id, String about, Double minutes, Boolean both) {
		return new EntryDraft(id, null, about, about == null ? TODAY : null, null, minutes, both, null, 0L);
	}

	private void create(String id, HabitDraft draft) {
		this.service.create(id, id + "-1", draft, OWNER).block();
		later(Duration.ofSeconds(1));
	}

	private void change(String versionId, HabitDraft draft) {
		this.service.change("h", versionId, draft, OWNER).block();
		later(Duration.ofSeconds(1));
	}

	private void later(Duration time) {
		this.now = this.now.plus(time);
	}

	private void tick(EntryDraft draft) {
		this.service.tick("h", draft, OWNER).block();
		later(Duration.ofSeconds(1));
	}

	private List<LocalDate> ticked() {
		return Entry.standing(this.ticks.all().collectList().block()).stream().map(Tick::date).toList();
	}

	private SavedHabit only() {
		return this.service.habits().block().active().getFirst();
	}

	private static Habit.Version least(double amount, LocalDate monday) {
		return new Habit.Version(monday, new Condition.OnDays(amount, null, 5));
	}

	@Test
	void eachConditionReadsBack() {
		create("a", protein(120, null));
		create("b", new HabitDraft("bedtime", null, null, null, null, null, "days", "most", 690.0, 5.0));
		create("c", byHand("Phone out of the bedroom"));
		create("d", yoga("sessions"));
		create("e", new HabitDraft("plan", null, null, "skin-care", null, null, null, null, null, 7.0));

		List<SavedHabit> habits = this.service.habits().block().active();
		assertThat(habits).extracting(habit -> habit.latest().condition())
			.containsExactly(new Condition.OnDays(120.0, null, 5), new Condition.OnDays(null, 690.0, 5),
					new Condition.OnDays(1.0, null, 6), new Condition.WeekTotal(3),
					new Condition.OnDays(1.0, null, 7));
		assertThat(habits).extracting(Listed::name)
			.containsExactly("Protein", "Bedtime", "Phone out of the bedroom", "yoga", "A plan or routine");
		assertThat(habits.getFirst().rules().made()).isEqualTo(TODAY);
		assertThat(habits.getFirst().rules().versions()).containsExactly(least(120, MONDAY));
	}

	@Test
	void aConditionThatCannotBeCheckedIsRefusedAtItsField() {
		refused("measure", () -> create("h", new HabitDraft("typed", null, null, null, "x", null, "days", "least", 1.0,
				5.0)));
		refused("text", () -> create("h", byHand(" ")));
		refused("text", () -> create("h", byHand("t".repeat(81))));
		refused("way", () -> create("h", new HabitDraft("sleep", null, null, null, null, null, "week", "least", 1.0,
				null)));
		refused("way", () -> create("h", new HabitDraft("protein", null, null, null, null, null, null, "least", 1.0,
				5.0)));
		refused("op", () -> create("h", new HabitDraft("protein", null, null, null, null, null, "week", "most", 1.0,
				null)));
		refused("op", () -> create("h", new HabitDraft("protein", null, null, null, null, null, "days", null, 1.0,
				5.0)));
		refused("amount", () -> create("h", new HabitDraft("protein", null, null, null, null, null, "days", "least",
				null, 5.0)));
		refused("amount", () -> create("h", new HabitDraft("protein", null, null, null, null, null, "week", "least",
				0.0, null)));
		for (Double days : new Double[] { null, 0.0, 8.0, 2.5 }) {
			refused("days", () -> create("h", new HabitDraft("protein", null, null, null, null, null, "days", "least",
					120.0, days)));
		}
		refused("from", () -> create("h", protein(120, MONDAY.plusWeeks(1))));
		assertThat(this.versions.records).isEmpty();
	}

	@Test
	void aChangeStartsOnAMondayFromThisWeekOn() {
		create("h", protein(120, null));

		refused("from", () -> change("h-2", protein(130, MONDAY.plusDays(1))));
		refused("from", () -> change("h-2", protein(130, MONDAY.minusWeeks(1))));
		change("h-2", protein(130, null));
		assertThat(only().rules().versions()).containsExactly(least(120, MONDAY), least(130, MONDAY.plusWeeks(1)));

		change("h-3", protein(140, MONDAY.plusWeeks(3)));
		assertThat(only().rules().versions()).as("a change that had not started is replaced")
			.containsExactly(least(120, MONDAY), least(140, MONDAY.plusWeeks(3)));

		later(Duration.ofDays(21));
		change("h-4", protein(150, MONDAY.plusWeeks(3)));
		assertThat(only().rules().versions()).containsExactly(least(120, MONDAY), least(150, MONDAY.plusWeeks(3)));
		assertThat(this.versions.records).hasSize(4);
		refused("measure", () -> change("h-5", byHand("Something else")));
	}

	@Test
	void theOrderEndAndRemovalWorkAsForGoals() {
		create("a", protein(120, null));
		create("b", byHand("Read"));
		this.service.order(List.of("b", "a"), OWNER).block();
		assertThat(this.service.habits().block().active()).extracting(Listed::id).containsExactly("b", "a");

		this.service.end("b", "b-2", "stopped", OWNER).block();
		assertThat(this.service.habits().block().active()).extracting(Listed::id).containsExactly("a");
		assertThat(this.service.habits().block().ended()).extracting(Listed::id).containsExactly("b");
		this.service.remove("b", "b-3", OWNER).block();
		assertThat(this.service.habits().block().ended()).isEmpty();
		assertThat(this.versions.records).hasSize(4);
	}

	@Test
	void aTickSetClearedAndSetAgainCounts() {
		create("h", byHand("Read"));

		tick(tick("t1", null, TODAY, false));
		assertThat(ticked()).containsExactly(TODAY);
		tick(tick("t2", "t1", TODAY, true));
		assertThat(ticked()).isEmpty();
		tick(tick("t3", "t2", TODAY, false));
		tick(tick("t4", null, TODAY.minusDays(3), false));
		assertThat(ticked()).containsExactlyInAnyOrder(TODAY, TODAY.minusDays(3));
		assertThat(this.service.tick("h", tick("t3", "t2", TODAY, false), OWNER).block()).isTrue();
		assertThat(this.ticks.records).hasSize(4);
	}

	@Test
	void ofTicksFromTwoDevicesTheOneMadeLastCounts() {
		create("h", byHand("Read"));

		tick(tick("phone", null, TODAY, false));
		tick(new EntryDraft("tablet", null, null, TODAY, null, null, null, true, 60_000L));

		assertThat(ticked()).containsExactly(TODAY);
	}

	@Test
	void aTickThatCannotCountIsRefused() {
		create("h", protein(120, null));
		refused("measure", () -> tick(tick("t", null, TODAY, false)));
		create("r", byHand("Read"));
		refused("ahead", () -> this.service.tick("r", tick("t", null, TODAY.plusDays(1), false), OWNER).block());
		refused("date", () -> this.service.tick("r", tick("t", null, null, false), OWNER).block());
		refused("gone", () -> this.service.tick("unknown", tick("t", null, TODAY, false), OWNER).block());
		this.service.remove("r", "r-2", OWNER).block();
		refused("gone", () -> this.service.tick("r", tick("t", null, TODAY, false), OWNER).block());
		assertThat(this.ticks.records).isEmpty();
	}

	@Test
	void aSessionHas1To600Minutes() {
		create("h", yoga("sessions"));
		for (Double minutes : new Double[] { null, 0.0, 601.0, 30.5 }) {
			refused("minutes", () -> this.service.session("h", session("s", null, minutes, null), OWNER).block());
		}

		this.service.session("h", session("s1", null, 1.0, null), OWNER).block();
		this.service.session("h", session("s2", null, 600.0, null), OWNER).block();
		assertThat(Entry.standing(this.sessions.all().collectList().block())).hasSize(2);
	}

	@ParameterizedTest
	@ValueSource(strings = { "km", "kcal", "load" })
	void aSessionForAHabitThatCountsSomethingElseIsRefused(String how) {
		create("h", yoga(how));

		refused("measure", () -> this.service.session("h", session("s", null, 45.0, null), OWNER).block());
	}

	@Test
	void keepBothChangesNothingElseOfASession() {
		create("h", yoga("minutes"));
		this.service.session("h", session("s1", null, 45.0, null), OWNER).block();
		later(Duration.ofSeconds(1));
		this.service.session("h", session("s2", "s1", null, true), OWNER).block();

		assertThat(Entry.standing(this.sessions.all().collectList().block())).singleElement()
			.returns("s2", Session::id)
			.returns(45, Session::minutes)
			.returns(TODAY, Session::date)
			.returns(true, Session::both);

		later(Duration.ofSeconds(1));
		this.service.session("h", new EntryDraft("s3", null, "s2", null, null, null, null, true, 0L), OWNER).block();
		assertThat(Entry.standing(this.sessions.all().collectList().block())).isEmpty();
	}

}
