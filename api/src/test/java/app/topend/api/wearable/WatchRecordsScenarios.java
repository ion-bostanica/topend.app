package app.topend.api.wearable;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;

import app.topend.api.wearable.application.SyncControl;
import app.topend.api.wearable.application.SyncGate;
import app.topend.api.wearable.application.SyncGate.Pass;
import app.topend.api.wearable.application.WatchRecords;
import app.topend.api.wearable.application.WatchRecords.Piece;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.application.port.out.WatchSource.Gap;
import app.topend.api.wearable.application.port.out.WatchSource.Levels;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import app.topend.api.wearable.domain.WatchReading;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** How days and activities are kept, the same with and without a database. */
public abstract class WatchRecordsScenarios {

	protected static final LocalDate TODAY = LocalDate.of(2026, 12, 28);

	protected static final LocalDate YESTERDAY = TODAY.minusDays(1);

	protected static final LocalDate BEFORE = TODAY.minusDays(2);

	protected static final LocalDate LAST_DAY = LocalDate.of(2027, 12, 1);

	protected static final WatchKey KEY = new WatchKey("secret-key-4711");

	protected static final Instant START = Instant.parse("2026-12-28T06:00:00Z");

	protected Instant now = START;

	protected final Clock clock = new Clock() {

		@Override
		public ZoneId getZone() {
			return ZoneOffset.UTC;
		}

		@Override
		public Clock withZone(ZoneId zone) {
			return this;
		}

		@Override
		public Instant instant() {
			return WatchRecordsScenarios.this.now;
		}

	};

	protected SyncGate gate;

	protected SyncControl sync;

	protected WatchRecords records;

	protected abstract WatchDayStore dayStore();

	protected abstract ActivityStore activityStore();

	protected abstract SyncStateStore stateStore();

	/** Every saved activity with its day. */
	protected abstract Map<String, LocalDate> activityDays();

	@BeforeEach
	void connected() {
		this.gate = new SyncGate(stateStore());
		this.sync = new SyncControl(stateStore(), dayStore(), this.gate);
		this.records = new WatchRecords(dayStore(), activityStore(), this.gate, this.clock);
		this.sync.connect(KEY, LAST_DAY, BEFORE).block();
	}

	protected static WatchDay day(LocalDate date, int score) {
		Instant end = date.atTime(6, 0).toInstant(ZoneOffset.UTC);
		return new WatchDay(date, new Night(end.minusSeconds(28_800), end, 80, 250, 100, 30, 20, score), 15,
				new Hrv(48, 40, 60, "BALANCED"), new BodyBattery(30, 85), 52);
	}

	protected static Activity run(String id, LocalDate day) {
		LocalDateTime start = day.atTime(2, 30);
		return new Activity(id, "running", start.toInstant(ZoneOffset.ofHours(2)), start, 1800L, 5000.5, 400, 50, 140,
				165, 90.5, 3.1, 0.4, "TEMPO");
	}

	protected static WatchReading reading(List<WatchDay> days, List<Activity> activities, WatchKind... failed) {
		return new WatchReading(days, activities, Set.of(failed), List.of(failed).contains(WatchKind.restingHeartRate)
				? Set.of() : Set.copyOf(days.stream().map(WatchDay::date).toList()));
	}

	protected boolean save(LocalDate from, LocalDate to, WatchReading reading) {
		return this.records.save(this.gate.pass().block(), new Piece(from, to, TODAY, reading)).block();
	}

	protected void saveThreeDays() {
		assertThat(save(BEFORE, TODAY, reading(List.of(day(BEFORE, 70), day(YESTERDAY, 75), day(TODAY, 80)),
				List.of(run("1", BEFORE), run("2", YESTERDAY))))).isTrue();
	}

	protected SavedDay saved(LocalDate date) {
		return dayStore().between(date, date).single().block();
	}

	private List<LocalDate> incomplete() {
		return this.records.incomplete().collectList().block();
	}

	@Test
	void aPieceSavedTwiceIsKeptOnceWithANewerTime() {
		saveThreeDays();
		List<SavedDay> first = dayStore().between(BEFORE, TODAY).collectList().block();
		this.now = START.plusSeconds(60);
		saveThreeDays();

		List<SavedDay> second = dayStore().between(BEFORE, TODAY).collectList().block();
		assertThat(second).hasSize(3).extracting(SavedDay::savedAt).containsOnly(this.now);
		assertThat(second).usingRecursiveFieldByFieldElementComparatorIgnoringFields("savedAt")
			.containsExactlyInAnyOrderElementsOf(first);
		assertThat(saved(YESTERDAY).day()).isEqualTo(day(YESTERDAY, 75));
		assertThat(activityDays()).isEqualTo(Map.of("1", BEFORE, "2", YESTERDAY));
	}

	@Test
	void aKindThatFailedKeepsItsValuesAndLeavesTheDayOpen() {
		saveThreeDays();
		WatchDay read = new WatchDay(BEFORE, day(BEFORE, 71).night(), null, null, null, 49);
		save(BEFORE, BEFORE, reading(List.of(read), List.of(), WatchKind.hrv, WatchKind.activities));

		SavedDay kept = saved(BEFORE);
		assertThat(kept.day())
			.isEqualTo(new WatchDay(BEFORE, day(BEFORE, 71).night(), null, new Hrv(48, 40, 60, "BALANCED"), null, 49));
		assertThat(kept.complete()).isFalse();
		assertThat(activityDays()).containsKeys("1", "2");
	}

	@Test
	void bodyBatteryStaysWithItsNightAndGoesWithAnotherOne() {
		save(BEFORE, YESTERDAY, reading(List.of(withBattery(BEFORE, 70, null), withBattery(YESTERDAY, 75, null)), List.of()));
		save(TODAY, TODAY, reading(List.of(withBattery(TODAY, 80, null)), List.of()));
		assertThat(gaps()).containsExactly(new Gap(TODAY, true, true), new Gap(YESTERDAY, true, true),
				new Gap(BEFORE, true, true));
		save(YESTERDAY, YESTERDAY, reading(List.of(withBattery(YESTERDAY, 75, null)), List.of()));

		this.records.addBattery(this.gate.pass().block(), BEFORE, TODAY, new Levels(
				Map.of(BEFORE, new BodyBattery(33, null), TODAY, new BodyBattery(34, null)),
				Set.of(BEFORE, YESTERDAY, TODAY), null)).block();

		assertThat(saved(BEFORE).day().bodyBattery()).isEqualTo(new BodyBattery(33, null));
		assertThat(gaps()).as("today is not over").containsExactly(new Gap(TODAY, false, true));

		save(BEFORE, BEFORE, reading(List.of(withBattery(BEFORE, 70, new BodyBattery(null, 81))), List.of()));
		assertThat(saved(BEFORE).day().bodyBattery()).isEqualTo(new BodyBattery(33, 81));
		assertThat(saved(BEFORE).batteryAsked()).isTrue();

		save(BEFORE, BEFORE, reading(List.of(withBattery(BEFORE, 71, null)), List.of()));
		assertThat(saved(BEFORE).day().bodyBattery()).isNull();
		assertThat(gaps()).contains(new Gap(BEFORE, true, true));
	}

	private List<Gap> gaps() {
		return this.records.batteryGaps(TODAY).collectList().block();
	}

	private static WatchDay withBattery(LocalDate date, int score, BodyBattery battery) {
		WatchDay day = day(date, score);
		return new WatchDay(date, day.night(), day.napMin(), day.hrv(), battery, day.restingHeartRate());
	}

	@Test
	void aNightThatIsMissingLaterStaysAndAnActivityGoes() {
		saveThreeDays();
		save(BEFORE, YESTERDAY, reading(List.of(), List.of(run("2", YESTERDAY))));

		assertThat(saved(BEFORE).day()).isEqualTo(day(BEFORE, 70));
		assertThat(activityDays()).isEqualTo(Map.of("2", YESTERDAY));
	}

	@Test
	void anActivityThatWasMovedIsOnItsNewDayOnly() {
		saveThreeDays();
		save(YESTERDAY, TODAY, reading(List.of(day(YESTERDAY, 75)), List.of(run("2", YESTERDAY), run("1", TODAY))));

		assertThat(activityDays()).isEqualTo(Map.of("1", TODAY, "2", YESTERDAY));
	}

	@Test
	void aDayIsCompleteWhenItIsOverWasReadWholeAndTheWatchSentALaterOne() {
		saveThreeDays();
		assertThat(incomplete()).containsExactly(TODAY);

		save(BEFORE.minusDays(2), BEFORE.minusDays(1), reading(List.of(), List.of()));
		assertThat(saved(BEFORE.minusDays(1)).complete()).as("a later day was saved before").isTrue();

		save(YESTERDAY, TODAY, reading(List.of(day(YESTERDAY, 75)), List.of()));
		assertThat(incomplete()).as("the watch has sent nothing after yesterday").containsExactly(TODAY, YESTERDAY);
	}

	@Test
	void onlyDaysWithoutARecordWereNeverSaved() {
		save(YESTERDAY, TODAY, reading(List.of(), List.of()));

		assertThat(this.records.neverSaved(BEFORE.minusDays(1), TODAY).collectList().block())
			.containsExactly(BEFORE, BEFORE.minusDays(1));
	}

	@Test
	void aDayAheadIsSavedOnlyWhenTheWatchHasBegunIt() {
		LocalDate ahead = TODAY.plusDays(1);
		save(TODAY, ahead, reading(List.of(day(TODAY, 80)), List.of()));
		assertThat(dayStore().dates(ahead, ahead).collectList().block()).isEmpty();

		save(TODAY, ahead, reading(List.of(day(TODAY, 80), day(ahead, 81)), List.of()));
		assertThat(saved(ahead).complete()).isFalse();
		assertThat(saved(TODAY).complete()).as("not over for the owner").isFalse();
	}

	@Test
	void aSaveThatWaitsWhileTheSyncIsStoppedSavesNothing() {
		Pass pass = this.gate.pass().block();
		CompletableFuture<Void> before = new CompletableFuture<>();
		CompletableFuture<Boolean> running = this.gate.write(pass, Mono.fromFuture(before)).toFuture();
		CompletableFuture<Void> stopping = this.sync.stopForErase(false).toFuture();
		CompletableFuture<Boolean> waiting = this.records
			.save(pass, new Piece(TODAY, TODAY, TODAY, reading(List.of(day(TODAY, 80)), List.of(run("1", TODAY)))))
			.toFuture();
		assertThat(stopping).isNotDone();
		assertThat(waiting).isNotDone();

		before.complete(null);

		assertThat(Mono.fromFuture(running).block(Duration.ofSeconds(10))).isTrue();
		assertThat(Mono.fromFuture(waiting).block(Duration.ofSeconds(10))).isFalse();
		assertThat(dayStore().dates(TODAY, TODAY).collectList().block()).isEmpty();
		assertThat(activityDays()).isEmpty();
		assertThat(this.gate.pass().blockOptional()).isEmpty();
	}

	@Test
	void aRunFromBeforeAStopSavesNothingAfterANewStart() {
		Pass before = this.gate.pass().block();
		this.sync.stopForErase(false).block();
		this.sync.start(BEFORE).block();
		Piece piece = new Piece(TODAY, TODAY, TODAY, reading(List.of(day(TODAY, 80)), List.of()));

		assertThat(this.records.save(before, piece).block()).isFalse();
		assertThat(this.sync.ended(before, new SyncState.End(null, Set.of(), null, this.now, TODAY)).block()).isFalse();
		assertThat(this.records.save(this.gate.pass().block(), piece).block()).isTrue();
	}

	@Test
	void aWriteThatFailsLetsTheNextOneIn() {
		Pass pass = this.gate.pass().block();

		assertThat(this.gate.write(pass, Mono.error(new IllegalStateException("no database")))
			.onErrorReturn(false)
			.block()).isFalse();
		saveThreeDays();
	}

	@Test
	void removingTheKeyKeepsWhatIsSavedTheFirstDayAndTheLastSync() {
		saveThreeDays();
		Pass pass = this.gate.pass().block();
		this.sync.ended(pass, new SyncState.End(null, Set.of(), null, START, TODAY)).block();
		this.sync.removeKey().block();

		assertThat(this.sync.state().block())
			.isEqualTo(new SyncState(false, null, BEFORE, null, null, Set.of(), null, START, TODAY));
		assertThat(stateStore().key().blockOptional()).isEmpty();
		assertThat(dayStore().dates(BEFORE, TODAY).count().block()).isEqualTo(3);
		assertThat(activityDays()).hasSize(2);
		assertThat(save(this.gate, pass)).isFalse();
	}

	private boolean save(SyncGate through, Pass pass) {
		return through.write(pass, Mono.error(new AssertionError("written"))).block();
	}

	@Test
	void aNewKeyDoesNotStartAStoppedSyncAndAFirstDayDoes() {
		this.sync.stopForErase(false).block();
		WatchKey other = new WatchKey("other-key");
		this.sync.replaceKey(other, LAST_DAY.plusDays(1)).block();

		assertThat(this.sync.state().block()).isEqualTo(new SyncState(true, LAST_DAY.plusDays(1), BEFORE,
				StoppedBy.erase, null, Set.of(), null, null, null));
		assertThat(this.gate.pass().blockOptional()).isEmpty();

		this.sync.start(YESTERDAY).block();

		assertThat(this.sync.state().block().stopped()).isFalse();
		assertThat(this.sync.state().block().firstDay()).isEqualTo(YESTERDAY);
		assertThat(this.gate.pass().block().key()).isEqualTo(other);
	}

	@Test
	void theEndOfARunIsKeptUntilTheNextOne() {
		Pass pass = this.gate.pass().block();
		this.sync.ended(pass, new SyncState.End(null, Set.of(), null, START, TODAY)).block();
		Instant again = START.plusSeconds(3600);
		this.sync
			.ended(pass, new SyncState.End(Trouble.part, Set.of(WatchKind.hrv, WatchKind.activities), again, null,
					null))
			.block();

		assertThat(this.sync.state().block()).isEqualTo(new SyncState(true, LAST_DAY, BEFORE, null, Trouble.part,
				Set.of(WatchKind.hrv, WatchKind.activities), again, START, TODAY));

		this.sync.ended(pass, new SyncState.End(null, Set.of(), null, again, null)).block();

		assertThat(this.sync.state().block())
			.isEqualTo(new SyncState(true, LAST_DAY, BEFORE, null, null, Set.of(), null, again, TODAY));
	}

	@Test
	void theStateAndThePassPrintNoKey() {
		assertThat(this.sync.state().block().toString()).contains("connected=true").doesNotContain(KEY.value());
		assertThat(this.gate.pass().block().toString()).contains("[key]").doesNotContain(KEY.value());
	}

}
