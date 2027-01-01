package app.topend.api.wearable;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

import app.topend.api.nutrition.adapter.in.web.TargetsController;
import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.wearable.adapter.in.nutrition.RecordedTraining;
import app.topend.api.wearable.application.SyncControl;
import app.topend.api.wearable.application.SyncGate;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.application.WatchRecords.Piece;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchReading;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.reactive.server.WebTestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** From a fetched activity to the answer of {@code GET /nutrition/targets}, with and without a database. */
abstract class TrainingTargetScenarios {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 28);

	static final LocalDate YESTERDAY = TODAY.minusDays(1);

	static final LocalDate BEFORE = TODAY.minusDays(2);

	/** The one weekday that is set to rest. */
	static final LocalDate FRIDAY = TODAY.minusDays(3);

	static final LocalDate SETTINGS_FROM = TODAY.minusDays(20);

	static final Instant NOW = Instant.parse("2026-12-28T20:00:00Z");

	/** Resting energy of 1,780 kcal by the factor 1.2. */
	static final long WITHOUT_TRAINING = 2136;

	protected SyncGate gate;

	protected SyncControl sync;

	protected WatchRecords records;

	private TargetsService targets;

	private WebTestClient client;

	protected abstract WatchDayStore dayStore();

	protected abstract ActivityStore activityStore();

	protected abstract SyncStateStore stateStore();

	protected abstract ProfileStore profileStore();

	protected abstract SettingsStore settingsStore();

	protected abstract WeighInStore weighInStore();

	protected abstract void empty();

	@BeforeEach
	void aProfileWith500PlannedOnEachDayButFriday() {
		empty();
		this.gate = new SyncGate(stateStore());
		this.sync = new SyncControl(stateStore(), dayStore(), this.gate);
		this.records = new WatchRecords(dayStore(), activityStore(), this.gate, Clock.fixed(NOW, ZoneOffset.UTC));
		this.targets = new TargetsService(profileStore(), settingsStore(),
				new SavedBodyWeight(weighInStore(), profileStore()), new RecordedTraining(dayStore(), activityStore()),
				PlannedDayTypePort.NOTHING_PLANNED,
				Clock.fixed(SETTINGS_FROM.atTime(9, 0).toInstant(ZoneOffset.UTC), ZoneOffset.UTC));
		this.client = WebTestClient.bindToController(new TargetsController(this.targets)).build();
		this.targets
			.saveProfile(new TargetsUseCase.ProfileInput(180.0, LocalDate.of(1996, 6, 1), Profile.Sex.male, 80.0, null,
					"UTC"), "owner-sub")
			.block();
		List<DayType> week = new ArrayList<>(Collections.nCopies(7, DayType.hard));
		week.set(4, DayType.rest);
		change(new TargetSettings.Change(null, new TargetSettings.DayFactors(500, 2, 1), null, null, week, null, null,
				null));
	}

	private void change(TargetSettings.Change change) {
		this.targets.saveSettings(change, "owner-sub").block();
	}

	protected void connect() {
		this.sync.connect(new WatchKey("key"), TODAY.plusYears(1), SETTINGS_FROM).block();
	}

	protected static Activity activity(String id, LocalDateTime start, Integer kcal, Integer resting) {
		return new Activity(id, "running", start.toInstant(ZoneOffset.UTC), start, 3000L, null, kcal, resting, null,
				null, null, null, null, null);
	}

	protected static Activity activity(String id, LocalDate day, Integer kcal, Integer resting) {
		return activity(id, day.atTime(8, 0), kcal, resting);
	}

	/** Saves the days with watch data on each up to {@code lastWithData}. */
	protected void fetched(LocalDate from, LocalDate to, LocalDate lastWithData, Activity... activities) {
		List<WatchDay> days = from.datesUntil(lastWithData.plusDays(1))
			.map(date -> new WatchDay(date, null, null, null, null, 52))
			.toList();
		WatchReading reading = new WatchReading(days, List.of(activities), Set.of(),
				Set.copyOf(days.stream().map(WatchDay::date).toList()));
		assertThat(this.records.save(this.gate.pass().block(), new Piece(from, to, TODAY, reading)).block()).isTrue();
	}

	protected JsonNode answer(LocalDate from, LocalDate to) {
		byte[] body = this.client.get()
			.uri("/nutrition/targets?from={from}&to={to}", from, to)
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.returnResult()
			.getResponseBody();
		return JsonMapper.builder().build().readTree(body);
	}

	protected void assertTarget(LocalDate date, long counted, String source, long planned, long recorded,
			boolean complete) {
		JsonNode target = answer(date, date).get(0);
		assertThat(target.get("date").asString()).isEqualTo(date.toString());
		assertThat(target.get("activityKcal").asLong()).isEqualTo(counted);
		assertThat(target.get("activitySource").asString()).isEqualTo(source);
		assertThat(target.get("plannedActivityKcal").asLong()).isEqualTo(planned);
		assertThat(target.get("recordedActivityKcal").asLong()).isEqualTo(recorded);
		assertThat(target.get("dayComplete").asBoolean()).isEqualTo(complete);
		assertThat(target.get("kcal").asLong()).isEqualTo(WITHOUT_TRAINING + counted);
	}

	@Test
	void ae1TodayKeepsThePlanUntilTheRecordingBeatsIt() {
		connect();
		Activity morning = activity("1", TODAY.atTime(7, 0), 300, null);
		fetched(TODAY, TODAY, TODAY, morning);
		assertTarget(TODAY, 500, "planned", 500, 300, false);

		fetched(TODAY, TODAY, TODAY, morning, activity("2", TODAY.atTime(18, 0), 350, null));
		assertTarget(TODAY, 650, "recorded", 500, 650, false);
	}

	@Test
	void ae2ACompleteDayTakesTheRecordingOrThePlanWhenNothingWasRecorded() {
		connect();
		fetched(BEFORE, TODAY, TODAY, activity("1", YESTERDAY, 300, null));

		assertTarget(YESTERDAY, 300, "recorded", 500, 300, true);
		assertTarget(BEFORE, 500, "planned", 500, 0, true);
	}

	@Test
	void ae3TheRestingPartIsTakenOff() {
		connect();
		fetched(YESTERDAY, TODAY, TODAY, activity("1", YESTERDAY, 300, 40));

		assertTarget(YESTERDAY, 260, "recorded", 500, 260, true);
	}

	@Test
	void aRecordingEqualToThePlanIsNamedOnAnOpenDay() {
		connect();
		fetched(TODAY, TODAY, TODAY, activity("1", TODAY, 540, 40));

		assertTarget(TODAY, 500, "recorded", 500, 500, false);
	}

	@Test
	void aRestDayWithoutARecordingCountsNothingAsPlanned() {
		connect();
		assertTarget(FRIDAY, 0, "planned", 0, 0, false);

		fetched(FRIDAY, TODAY, TODAY);
		assertTarget(FRIDAY, 0, "planned", 0, 0, true);
	}

	@Test
	void aPastDayThatIsNotCompleteUsesTheHigherOne() {
		connect();
		fetched(BEFORE, YESTERDAY, BEFORE, activity("1", BEFORE, 300, null), activity("2", YESTERDAY, 700, null));

		assertTarget(BEFORE, 500, "planned", 500, 300, false);
		assertTarget(YESTERDAY, 700, "recorded", 500, 700, false);
	}

	@Test
	void aDayNeverFetchedAndADayAheadTakeThePlan() {
		connect();
		fetched(YESTERDAY, TODAY, TODAY);

		assertTarget(BEFORE, 500, "planned", 500, 0, false);
		assertTarget(TODAY.plusDays(1), 500, "planned", 500, 0, false);
	}

	@Test
	void activitiesOfADayAreAddedUpAndOneOverMidnightCountsWhereItBegan() {
		connect();
		fetched(BEFORE, TODAY, TODAY, activity("1", BEFORE, 200, 20), activity("2", BEFORE.atTime(23, 50), 250, 30));

		assertTarget(BEFORE, 400, "recorded", 500, 400, true);
		assertTarget(YESTERDAY, 500, "planned", 500, 0, true);
	}

	@Test
	void aRestingPartOverTheEnergyAndAMissingEnergyCountNothing() {
		connect();
		fetched(BEFORE, TODAY, TODAY, activity("1", BEFORE, 30, 40), activity("2", BEFORE, 100, 10),
				activity("3", YESTERDAY, null, 40), activity("4", YESTERDAY, null, null));

		assertTarget(BEFORE, 90, "recorded", 500, 90, true);
		assertTarget(YESTERDAY, 500, "planned", 500, 0, true);
	}

	@Test
	void theRecordingTakesThePhasesShareAsThePlanDid() {
		connect();
		change(new TargetSettings.Change(null, null, null, null, null, GoalPhase.loseFat, null, null));
		fetched(YESTERDAY, TODAY, TODAY, activity("1", YESTERDAY, 300, null));

		assertThat(answer(YESTERDAY, YESTERDAY).get(0).get("kcal").asLong())
			.isEqualTo(Math.round((WITHOUT_TRAINING + 300) * 0.85));
		assertThat(answer(BEFORE, BEFORE).get(0).get("kcal").asLong())
			.isEqualTo(Math.round((WITHOUT_TRAINING + 500) * 0.85));
	}

	@Test
	void withoutGarminEveryTargetIsThePlannedOneAsBefore() {
		JsonNode week = answer(TODAY.minusDays(6), TODAY);

		assertThat(week).hasSize(7).allSatisfy(target -> {
			boolean rest = target.get("date").asString().equals(FRIDAY.toString());
			assertThat(target.get("activitySource").asString()).isEqualTo("planned");
			assertThat(target.get("activityKcal").asLong()).isEqualTo(rest ? 0 : 500);
			assertThat(target.get("kcal").asLong()).isEqualTo(WITHOUT_TRAINING + (rest ? 0 : 500));
			assertThat(target.get("proteinG").asLong()).isEqualTo(rest ? 128 : 160);
			assertThat(target.get("fatG").asLong()).isEqualTo(rest ? 64 : 80);
			assertThat(target.get("carbsG").asLong()).isEqualTo(rest ? 262 : 319);
		});
	}

}
