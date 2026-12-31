package app.topend.api.goals;

import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.goals.application.GoalsService;
import app.topend.api.goals.application.port.in.NoZone;
import app.topend.api.goals.domain.Entry;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.Line;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.TypedNumber;
import app.topend.api.goals.domain.Version;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GoalsServiceTest {

	static final String OWNER = "owner-sub";

	/** Late on the 29th in UTC, already the 30th, a Wednesday, in the owner's zone. */
	static final Instant NOW = Instant.parse("2026-12-29T23:30:00Z");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final LocalDate END = LocalDate.of(2027, 3, 24);

	private final InMemoryRecordStore<GoalVersion> versions = InMemoryRecordStore.ofVersions();

	private final InMemoryRecordStore<TypedNumber> numbers = InMemoryRecordStore.ofEntries();

	private Instant now = NOW;

	private Mono<ZoneId> zone = Mono.just(ZoneId.of("Europe/Berlin"));

	private final GoalsService service = new GoalsService(this.versions, this.numbers, new InMemoryOrderStore(),
			() -> this.zone, ((InstantSource) () -> this.now).withZone(ZoneOffset.UTC));

	static GoalDraft of(String measure, String kind, String how, String plan) {
		return new GoalDraft(measure, kind, how, plan, null, null, "reach", 10.0, 20.0, END, null);
	}

	static GoalDraft weight(double target, LocalDate end) {
		return new GoalDraft("weight", null, null, null, null, null, "reach", 84.0, target, end, null);
	}

	static GoalDraft bench(String name, String unit) {
		return new GoalDraft("typed", null, null, null, unit, name, "reach", 80.0, 95.0, END, null);
	}

	static EntryDraft number(String id, String about, LocalDate date, Double value) {
		return new EntryDraft(id, null, about, date, value, null, null, null, 0L);
	}

	private void create(String id, GoalDraft draft) {
		this.service.create(id, id + "-1", draft, OWNER).block();
		this.now = this.now.plusSeconds(1);
	}

	private void change(String id, String versionId, GoalDraft draft) {
		this.service.change(id, versionId, draft, OWNER).block();
		this.now = this.now.plusSeconds(1);
	}

	private List<String> active() {
		return this.service.goals().block().active().stream().map(Listed::id).toList();
	}

	private SavedGoal only() {
		return this.service.goals().block().active().getFirst();
	}

	private List<Double> standing() {
		return Entry.standing(this.numbers.all().collectList().block()).stream().map(TypedNumber::value).toList();
	}

	static void refused(String code, ThrowingCallable call) {
		assertThatThrownBy(call).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo(code));
	}

	@ParameterizedTest
	@ValueSource(strings = { "weight", "energy", "energyBalance", "protein", "carbs", "fat", "sleep", "bedtime",
			"wakeTime", "sleepScore", "naps", "heartRateVariability", "restingHeartRate", "bodyBattery" })
	void everySavedMeasureReadsBack(String measure) {
		create("g", of(measure, null, null, null));

		assertThat(only().measured().name()).isEqualTo(measure);
		assertThat(only().measured().how()).isNull();
		assertThat(only().rules().lines()).containsExactly(new Line(TODAY, 10, 20, END, null));
		assertThat(only().name()).isNotBlank();
	}

	@ParameterizedTest
	@ValueSource(strings = { "sessions", "minutes", "km", "kcal", "load" })
	void trainingReadsBackWithItsKindAndItsWayOfCounting(String how) {
		create("g", of("training", "running", how, null));

		assertThat(only().measured()).extracting(Measured::name, Measured::kind, Measured::how)
			.containsExactly("training", "running", how);
	}

	@Test
	void aPlanAndANumberOfItsOwnReadBack() {
		create("p", of("plan", null, null, "skin-care"));
		create("n", bench(" Bench press ", "kg"));

		List<SavedGoal> goals = this.service.goals().block().active();
		assertThat(goals.getFirst().measured().plan()).isEqualTo("skin-care");
		assertThat(goals.getLast().measured().unit()).isEqualTo("kg");
		assertThat(goals.getLast().name()).isEqualTo("Bench press");
	}

	@Test
	void aMeasureWithoutWhatItNeedsIsRefusedAtThatField() {
		refused("kind", () -> create("g", of("training", " ", "sessions", null)));
		refused("how", () -> create("g", of("training", "yoga", null, null)));
		refused("how", () -> create("g", of("training", "yoga", "laps", null)));
		refused("plan", () -> create("g", of("plan", null, null, null)));
		for (String unknown : new String[] { null, "steps", "tick", "trainingKm" }) {
			refused("measure", () -> create("g", of(unknown, "yoga", "km", null)));
		}
		refused("version", () -> create("g", null));
		assertThat(this.versions.records).isEmpty();
	}

	@Test
	void aLineThatCannotBeDrawnIsRefusedAtItsField() {
		refused("end", () -> create("g", weight(78, TODAY)));
		refused("end", () -> create("g", weight(78, TODAY.minusDays(1))));
		refused("end", () -> create("g", weight(78, null)));
		refused("target", () -> create("g", weight(84, END)));
		refused("target", () -> create("g", weight(-1, END)));
		refused("target", () -> create("g", weight(Double.NaN, END)));
		refused("start", () -> create("g",
				new GoalDraft("weight", null, null, null, null, null, "reach", null, 78.0, END, null)));
		refused("type", () -> create("g",
				new GoalDraft("weight", null, null, null, null, null, null, 84.0, 78.0, END, null)));
		refused("target", () -> create("g",
				new GoalDraft("bedtime", null, null, null, null, null, "reach", 600.0, 1440.0, END, null)));

		create("g", weight(78, TODAY.plusDays(1)));
		assertThat(active()).containsExactly("g");
	}

	@Test
	void namesAndUnitsHaveTheirLength() {
		refused("name", () -> create("g", bench("n".repeat(61), "kg")));
		refused("name", () -> create("g", bench(" ", "kg")));
		refused("unit", () -> create("g", bench("Bench press", "u".repeat(21))));

		create("g", bench("n".repeat(60), "u".repeat(20)));
		assertThat(only().name()).hasSize(60);
	}

	@Test
	void aNumberThatIsKeptNeedsAMarginAndNoStart() {
		for (Double margin : new Double[] { null, 0.0, -1.0, Double.POSITIVE_INFINITY }) {
			refused("margin", () -> create("g",
					new GoalDraft("sleep", null, null, null, null, null, "keep", null, 450.0, END, margin)));
		}

		create("g", new GoalDraft("sleep", null, null, null, null, null, "keep", null, 450.0, END, 20.0));
		assertThat(only().rules().lines()).containsExactly(new Line(TODAY, 450, 450, END, 20.0));
	}

	@Test
	void aChangedTargetStartsANewLineTodayAndTheEarlierVersionStays() {
		create("g", weight(78, END));
		this.now = this.now.plus(Duration.ofDays(10));
		change("g", "g-2",
				new GoalDraft(null, null, null, null, null, "Summer", null, 82.5, 77.0, END.plusDays(7), null));

		assertThat(only().rules().lines()).containsExactly(new Line(TODAY, 84, 78, END, null),
				new Line(TODAY.plusDays(10), 82.5, 77, END.plusDays(7), null));
		assertThat(only().name()).isEqualTo("Summer");
		refused("target", () -> change("g", "g-3", weight(84, END)));
		refused("start", () -> change("g", "g-3",
				new GoalDraft(null, null, null, null, null, null, null, null, 76.0, END, null)));
	}

	@Test
	void aChangedNameKeepsTheLineAlsoAfterTheDeadline() {
		create("g", weight(78, END));
		this.now = this.now.plus(Duration.ofDays(200));
		change("g", "g-2", new GoalDraft(null, null, null, null, null, "Summer", null, null, 78.0, END, null));

		assertThat(only().versions()).hasSize(2);
		assertThat(only().rules().lines()).containsOnly(new Line(TODAY, 84, 78, END, null));
	}

	@Test
	void theMeasureAndTheTypeStayAsTheyWere() {
		create("g", of("training", "yoga", "sessions", null));

		refused("measure", () -> change("g", "g-2", of("weight", null, null, null)));
		refused("kind", () -> change("g", "g-2", of("training", "running", "sessions", null)));
		refused("how", () -> change("g", "g-2", of("training", "yoga", "km", null)));
		refused("type", () -> change("g", "g-2",
				new GoalDraft(null, null, null, null, null, null, "keep", null, 3.0, END, 1.0)));
		create("n", bench("Bench press", "kg"));
		refused("unit", () -> change("n", "n-2", bench("Bench press", "lb")));
		change("g", "g-2", of("training", "yoga", "sessions", null));
	}

	@Test
	void aFieldThatDoesNotBelongToTheMeasureIsLeftOutWhenItIsMadeAndWhenItIsChanged() {
		create("g", new GoalDraft("weight", "yoga", "km", "cr", "kg", null, "reach", 84.0, 78.0, END, null));
		change("g", "g-2", new GoalDraft("weight", "yoga", "km", "cr", "kg", null, "reach", 82.0, 77.0, END, null));

		assertThat(only().measured()).isEqualTo(new Measured(Measure.weight, null, null, null));
		assertThat(only().latest().target()).isEqualTo(77);
	}

	@Test
	void theDeadlineOfAGoalThatStandsOnItsTargetCanMoveAlone() {
		create("g", weight(78, END));
		change("g", "g-2",
				new GoalDraft(null, null, null, null, null, null, null, 78.0, 78.0, END.plusDays(7), null));

		assertThat(only().rules().lines().getLast()).isEqualTo(new Line(TODAY, 78, 78, END.plusDays(7), null, -1));
		refused("target", () -> change("g", "g-3",
				new GoalDraft(null, null, null, null, null, null, null, 77.0, 77.0, END.plusDays(7), null)));
	}

	@Test
	void theOrderIsKeptAndHasToNameEveryActiveGoalOnce() {
		create("a", weight(78, END));
		create("b", weight(77, END));
		create("c", weight(76, END));
		assertThat(active()).containsExactly("a", "b", "c");

		this.service.order(List.of("c", "a", "b"), OWNER).block();
		assertThat(active()).containsExactly("c", "a", "b");
		refused("ids", () -> this.service.order(List.of("c", "a"), OWNER).block());
		refused("ids", () -> this.service.order(List.of("c", "a", "b", "a"), OWNER).block());
		refused("ids", () -> this.service.order(null, OWNER).block());
		assertThat(active()).containsExactly("c", "a", "b");

		this.service.remove("a", "a-2", OWNER).block();
		this.service.order(List.of("b", "a", "c"), OWNER).block();
		assertThat(active()).containsExactly("b", "c");
		create("d", weight(75, END));
		assertThat(active()).containsExactly("b", "c", "d");
	}

	@Test
	void anEndMovesAGoalAndARemovalTakesItAwayButKeepsItsRecords() {
		create("a", weight(78, END));
		create("b", weight(77, END));
		refused("reason", () -> this.service.end("a", "a-2", "paused", OWNER).block());
		this.service.end("a", "a-2", "finished", OWNER).block();

		assertThat(active()).containsExactly("b");
		SavedGoal ended = this.service.goals().block().ended().getFirst();
		assertThat(ended.end().reason()).isEqualTo(Version.Reason.finished);
		assertThat(ended.endedOn()).isEqualTo(TODAY);
		refused("ended", () -> change("a", "a-3", weight(76, END)));
		refused("ended", () -> this.service.end("a", "a-3", "stopped", OWNER).block());

		this.service.remove("a", "a-3", OWNER).block();
		this.service.remove("a", "a-4", OWNER).block();
		this.service.remove("unknown", "u-1", OWNER).block();
		assertThat(this.service.goals().block().ended()).isEmpty();
		assertThat(this.versions.records).containsOnlyKeys("a-1", "a-2", "a-3", "b-1");
		refused("gone", () -> change("a", "a-5", weight(76, END)));
		refused("id", () -> this.service.create("a", "a-5", weight(76, END), OWNER).block());
	}

	@Test
	void aRepeatedVersionSavesNothingNew() {
		create("a", weight(78, END));

		assertThat(this.service.create("a", "a-1", weight(78, END), OWNER).block().repeated()).isTrue();
		assertThat(this.versions.records).hasSize(1);
		refused("versionId", () -> this.service.end("a", "a-1", "stopped", OWNER).block());
		refused("versionId", () -> this.service.create("b", "a-1", weight(78, END), OWNER).block());
		refused("id", () -> this.service.create("no id", "b-1", weight(78, END), OWNER).block());
	}

	@Test
	void aNumberIsAddedChangedAndRemoved() {
		create("n", bench("Bench press", "kg"));

		assertThat(this.service.number("n", number("e1", null, TODAY, 82.5), OWNER).block()).isFalse();
		assertThat(this.service.number("n", number("e1", null, TODAY, 82.5), OWNER).block()).isTrue();
		refused("id", () -> this.service.number("n", number("e1", null, TODAY, 90.0), OWNER).block());
		this.now = this.now.plusSeconds(1);
		this.service.number("n", number("e2", "e1", TODAY.minusDays(1), null), OWNER).block();
		assertThat(standing()).containsExactly(82.5);
		assertThat(Entry.standing(this.numbers.all().collectList().block()).getFirst().date())
			.isEqualTo(TODAY.minusDays(1));
		this.now = this.now.plusSeconds(1);
		this.service.number("n", number("e3", "e1", null, 85.0), OWNER).block();
		assertThat(standing()).containsExactly(85.0);

		this.now = this.now.plusSeconds(1);
		EntryDraft removal = new EntryDraft("e4", null, "e3", null, null, null, null, true, 0L);
		this.service.number("n", removal, OWNER).block();
		assertThat(this.service.number("n", removal, OWNER).block()).isTrue();
		assertThat(standing()).isEmpty();
		assertThat(this.numbers.records).hasSize(4);
		refused("gone", () -> this.service.number("n", number("e5", "e1", TODAY, 1.0), OWNER).block());
		refused("gone", () -> this.service.number("n", number("e5", "unknown", TODAY, 1.0), OWNER).block());
		refused("about", () -> this.service
			.number("n", new EntryDraft("e5", null, null, TODAY, null, null, null, true, 0L), OWNER)
			.block());
	}

	@Test
	void anEntryThatReplacesOneStillOnItsWayCountsAlone() {
		create("n", bench("Bench press", "kg"));

		this.service.number("n", new EntryDraft("e2", "e1", null, TODAY, 85.0, null, null, null, 0L), OWNER).block();
		this.service.number("n", new EntryDraft("e1", null, null, TODAY, 82.5, null, null, null, 9L), OWNER).block();

		assertThat(standing()).containsExactly(85.0);
	}

	@ParameterizedTest
	@CsvSource({ "2026-12-31,0,ahead", "2026-12-30,-1,ahead", "1899-12-31,0,date", ",0,date" })
	void aNumberAheadOfNowOrWithoutADayIsRefused(LocalDate date, long ageMs, String code) {
		create("n", bench("Bench press", "kg"));

		refused(code, () -> this.service
			.number("n", new EntryDraft("e", null, null, date, 82.5, null, null, null, ageMs), OWNER)
			.block());
	}

	@Test
	void aNumberForAGoalThatIsGoneOrTakesNoneIsRefused() {
		create("w", weight(78, END));
		create("n", bench("Bench press", "kg"));

		refused("measure", () -> this.service.number("w", number("e", null, TODAY, 80.0), OWNER).block());
		refused("value", () -> this.service.number("n", number("e", null, TODAY, null), OWNER).block());
		refused("gone", () -> this.service.number("unknown", number("e", null, TODAY, 80.0), OWNER).block());
		this.service.remove("n", "n-2", OWNER).block();
		refused("gone", () -> this.service.number("n", number("e", null, TODAY, 80.0), OWNER).block());
		assertThat(this.numbers.records).isEmpty();
	}

	@Test
	void anEndedGoalTakesANumberForADayBeforeItsEndOnly() {
		create("n", bench("Bench press", "kg"));
		this.service.end("n", "n-2", "stopped", OWNER).block();
		this.now = this.now.plus(Duration.ofDays(1));

		refused("ended", () -> this.service.number("n", number("e", null, TODAY.plusDays(1), 80.0), OWNER).block());
		assertThat(this.service.number("n", number("e", null, TODAY, 80.0), OWNER).block()).isFalse();
	}

	@Test
	void withoutAProfileNothingIsSaved() {
		this.zone = Mono.empty();

		assertThatThrownBy(() -> create("g", weight(78, END))).isInstanceOf(NoZone.class);
		assertThatThrownBy(() -> this.service.goals().block()).isInstanceOf(NoZone.class);
		assertThatThrownBy(() -> this.service.order(List.of(), OWNER).block()).isInstanceOf(NoZone.class);
		assertThatThrownBy(() -> this.service.number("g", number("e", null, TODAY, 1.0), OWNER).block())
			.isInstanceOf(NoZone.class);
	}

}
