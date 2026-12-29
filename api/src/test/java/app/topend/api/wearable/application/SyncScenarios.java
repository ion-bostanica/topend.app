package app.topend.api.wearable.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import app.topend.api.wearable.adapter.out.garmin.FakeGarmin;
import app.topend.api.wearable.adapter.out.garmin.FakeGarmin.Request;
import app.topend.api.wearable.adapter.out.garmin.FakeGarmin.Response;
import app.topend.api.wearable.adapter.out.garmin.GarminClient;
import app.topend.api.wearable.application.port.in.SyncUseCase.NotNow;
import app.topend.api.wearable.application.port.in.SyncUseCase.Problem;
import app.topend.api.wearable.application.port.in.SyncUseCase.Standing;
import app.topend.api.wearable.application.port.in.SyncUseCase.Unreachable;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The sync against the fake Garmin server, minute by minute, the same with and without a database. */
@ExtendWith(OutputCaptureExtension.class)
abstract class SyncScenarios {

	static final ZoneId BERLIN = ZoneId.of("Europe/Berlin");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 28);

	static final LocalDate YESTERDAY = TODAY.minusDays(1);

	static final WatchKey KEY = new WatchKey(FakeGarmin.KEY);

	static final WatchKey OTHER_KEY = new WatchKey("fake-garmin-key-other");

	private WatchDayStore days;

	private ActivityStore activities;

	private SyncStateStore states;

	private volatile Instant now;

	private volatile ZoneId zone = BERLIN;

	private final Clock clock = ((InstantSource) () -> this.now).withZone(ZoneOffset.UTC);

	private FakeGarmin garmin;

	private SyncControl control;

	private SyncRun run;

	private SyncService sync;

	private int marked;

	protected abstract void empty();

	protected abstract WatchDayStore dayStore();

	protected abstract ActivityStore activityStore();

	protected abstract SyncStateStore stateStore();

	protected abstract Set<String> activityIds();

	@BeforeEach
	void start() {
		empty();
		this.days = dayStore();
		this.activities = activityStore();
		this.states = stateStore();
		this.garmin = new FakeGarmin();
		this.garmin.recorded(day -> !day.isAfter(today()));
		at(TODAY, "10:00");
		restart();
	}

	@AfterEach
	void stop() {
		this.garmin.close();
	}

	private void restart() {
		SyncGate gate = new SyncGate(this.states);
		this.control = new SyncControl(this.states, this.days, gate);
		WatchRecords records = new WatchRecords(this.days, this.activities, gate, this.clock);
		GarminClient client = new GarminClient(this.garmin.url(), JsonMapper.builder().build(), this.clock,
				Duration.ofSeconds(5), Duration.ofSeconds(20), Duration.ZERO);
		this.run = new SyncRun(this.control, gate, records, client, () -> Mono.justOrEmpty(this.zone), this.clock,
				Duration.ofMillis(20));
		this.sync = new SyncService(this.control, this.run, records, client, () -> Mono.justOrEmpty(this.zone),
				this.clock);
	}

	private LocalDate today() {
		return LocalDate.ofInstant(this.now, this.zone == null ? BERLIN : this.zone);
	}

	private void at(LocalDate day, String time) {
		this.now = LocalDateTime.of(day, LocalTime.parse(time)).atZone(this.zone).toInstant();
	}

	private void settle() {
		waitFor(() -> !this.run.running());
	}

	private static void waitFor(BooleanSupplier condition) {
		long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
		while (!condition.getAsBoolean()) {
			assertThat(System.nanoTime()).as("waited too long").isLessThan(end);
			try {
				Thread.sleep(5);
			}
			catch (InterruptedException ex) {
				throw new IllegalStateException(ex);
			}
		}
	}

	private void connect(LocalDate firstDay) {
		this.sync.enterKey(KEY, TODAY.plusDays(300), firstDay).block();
	}

	private void connected(LocalDate firstDay) {
		connect(firstDay);
		settle();
		mark();
	}

	private void look() {
		this.sync.startWhenDue().block();
		settle();
	}

	private void look(LocalDate day, String time) {
		at(day, time);
		look();
	}

	private void mark() {
		this.marked = this.garmin.requests().size();
	}

	private static String range(LocalDate from, LocalDate to) {
		return from + "/" + to;
	}

	/** What was asked for since the last mark, piece by piece. */
	private List<String> pieces() {
		return this.garmin.requests()
			.stream()
			.skip(this.marked)
			.filter(request -> request.kind() == WatchKind.sleep)
			.map(request -> range(request.from(), request.to()))
			.toList();
	}

	private List<Request> sent() {
		return this.garmin.requests().stream().skip(this.marked).toList();
	}

	private Map<LocalDate, SavedDay> saved() {
		return this.days.between(LocalDate.of(2000, 1, 1), LocalDate.of(2030, 1, 1))
			.collectList()
			.block()
			.stream()
			.collect(Collectors.toMap(SavedDay::date, day -> day));
	}

	private Standing standing() {
		return this.sync.standing().block();
	}

	private Trouble trouble() {
		return standing().sync().trouble();
	}

	private void refusedWith(Runnable asked, Class<? extends Problem> type, String code) {
		assertThatThrownBy(asked::run).isInstanceOfSatisfying(type,
				problem -> assertThat(problem.code()).isEqualTo(code));
	}

	private Instant instant(String time) {
		return LocalDateTime.of(today(), LocalTime.parse(time)).atZone(this.zone).toInstant();
	}

	/** Holds the first request for resting heart rates that fits, runs the step, then lets it go. */
	private void whileWaiting(Predicate<Request> held, Runnable step) {
		whileWaiting(() -> this.sync.syncNow().block(), held, step);
	}

	private void whileWaiting(Runnable start, Predicate<Request> held, Runnable step) {
		CountDownLatch waiting = new CountDownLatch(1);
		CountDownLatch go = new CountDownLatch(1);
		this.garmin.answer(WatchKind.restingHeartRate, request -> {
			if (waiting.getCount() > 0 && held.test(request)) {
				waiting.countDown();
				await(go);
			}
			return this.garmin.usual(request);
		});
		start.run();
		try {
			await(waiting);
			step.run();
		}
		finally {
			go.countDown();
		}
		settle();
		this.garmin.answerAsUsual(WatchKind.restingHeartRate);
	}

	private static void await(CountDownLatch latch) {
		try {
			assertThat(latch.await(20, TimeUnit.SECONDS)).isTrue();
		}
		catch (InterruptedException ex) {
			throw new IllegalStateException(ex);
		}
	}

	@Test
	void ae1ASecondSyncFetchesTodayYesterdayAndWhatIsNotComplete() {
		connected(TODAY.minusDays(6));
		Map<LocalDate, SavedDay> first = saved();
		assertThat(first).hasSize(7);
		assertThat(first.values().stream().filter(day -> !day.complete())).extracting(SavedDay::date)
			.containsExactly(TODAY);

		this.now = this.now.plusSeconds(60);
		this.sync.syncNow().block();
		settle();

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY));
		Map<LocalDate, SavedDay> second = saved();
		assertThat(second).hasSize(7);
		first.forEach((date, day) -> {
			if (date.isBefore(YESTERDAY)) {
				assertThat(second.get(date)).isEqualTo(day);
			}
		});

		SavedDay open = first.get(TODAY.minusDays(4));
		this.days.save(List.of(new SavedDay(open.day(), open.watchData(), false, open.savedAt(),
				open.batteryAsked()))).block();
		mark();
		this.sync.syncNow().block();
		settle();

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY), range(open.date(), open.date()));
		assertThat(saved().get(open.date()).complete()).isTrue();
	}

	@Test
	void ae2ASyncAskedForInAFirstFetchIsServedBeforeTheNextEarlierPiece() {
		at(LocalDate.of(2026, 12, 4), "10:00");
		LocalDate today = today();
		LocalDate september = LocalDate.of(2026, 9, 1);
		LocalDate firstDay = LocalDate.of(2026, 8, 10);
		this.garmin.exchange(request -> Response.status(500));
		this.control.connect(KEY, TODAY, firstDay).block();
		this.garmin.exchange(request -> this.garmin.newToken());

		whileWaiting(request -> request.from().equals(september), () -> {
			assertThat(standing().reachedDay()).isEqualTo(LocalDate.of(2026, 10, 2));
			this.sync.syncNow().block();
			this.sync.syncNow().block();
		});

		assertThat(pieces()).containsExactly(range(today.minusDays(1), today),
				range(LocalDate.of(2026, 11, 2), LocalDate.of(2026, 12, 2)),
				range(LocalDate.of(2026, 10, 2), LocalDate.of(2026, 11, 1)),
				range(september, LocalDate.of(2026, 10, 1)), range(today.minusDays(1), today),
				range(firstDay, LocalDate.of(2026, 8, 31)));
		assertThat(standing().reachedDay()).isNull();
	}

	@Test
	void ae5NoRequestLeavesBeforeTheNamedTimeAndTheSavedDaysStay() {
		at(TODAY, "13:30");
		this.garmin.answer(WatchKind.sleep, request -> request.to().isBefore(YESTERDAY)
				? Response.tooMany("Mon, 28 Dec 2026 13:05:00 GMT") : this.garmin.usual(request));
		connected(TODAY.minusDays(20));

		assertThat(trouble()).isEqualTo(Trouble.limited);
		assertThat(standing().sync().againAt()).isEqualTo(instant("14:05"));
		assertThat(standing().sync().lastSyncAt()).as("today and yesterday came whole").isNotNull();
		assertThat(saved()).containsOnlyKeys(TODAY, YESTERDAY);
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "limited");
		refusedWith(() -> this.sync.enterKey(OTHER_KEY, TODAY, null).block(), Unreachable.class, "unreachable");
		this.sync.goBackTo(TODAY.minusDays(25)).block();
		look();
		restart();
		look(TODAY, "14:04");
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "limited");
		refusedWith(() -> this.sync.enterKey(OTHER_KEY, TODAY, null).block(), Unreachable.class, "unreachable");
		assertThat(sent()).isEmpty();

		this.garmin.answerAsUsual(WatchKind.sleep);
		look(TODAY, "14:05");

		assertThat(trouble()).isNull();
		assertThat(saved()).hasSize(26);
	}

	@Test
	void aWaitNamedWhileAKeyIsCheckedHoldsForTheSyncToo() {
		connected(YESTERDAY);
		this.garmin.exchange(request -> Response.tooMany("600"));
		refusedWith(() -> this.sync.enterKey(OTHER_KEY, TODAY, null).block(), Unreachable.class, "unreachable");
		mark();

		assertThat(trouble()).isEqualTo(Trouble.limited);
		assertThat(standing().sync().againAt()).isEqualTo(this.now.plusSeconds(600));
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "limited");
		assertThat(sent()).isEmpty();
		this.now = this.now.plusSeconds(600);
		assertThat(trouble()).isNull();
	}

	@Test
	void aFirstFetchOfAYearGoesBackwardsAndOnAfterARestart() {
		LocalDate firstDay = TODAY.minusYears(1);
		LocalDate broken = TODAY.minusDays(70);
		this.garmin.answer(WatchKind.restingHeartRate, request -> {
			if (request.from().isBefore(broken)) {
				this.zone = null;
			}
			return this.garmin.usual(request);
		});
		connect(firstDay);
		settle();
		this.zone = BERLIN;
		this.garmin.answerAsUsual(WatchKind.restingHeartRate);
		List<String> before = pieces();
		assertThat(before.subList(0, 3)).containsExactly(range(YESTERDAY, TODAY),
				range(TODAY.minusDays(32), TODAY.minusDays(2)), range(TODAY.minusDays(63), TODAY.minusDays(33)));
		LocalDate reached = standing().reachedDay();
		assertThat(reached).isEqualTo(TODAY.minusDays(94));

		mark();
		restart();
		look(TODAY, "10:01");

		assertThat(pieces().getFirst()).isEqualTo(range(reached.minusDays(31), reached.minusDays(1)));
		assertThat(pieces()).doesNotContain(range(YESTERDAY, TODAY)).doesNotHaveDuplicates();
		assertThat(saved()).hasSize(366);
		assertThat(standing().reachedDay()).isNull();
		mark();
		look(TODAY, "10:02");
		assertThat(sent()).isEmpty();
	}

	@Test
	void anEarlierFirstDayFetchesTheDaysInBetweenOnly() {
		connected(TODAY.minusDays(5));

		this.sync.goBackTo(TODAY.minusDays(9)).block();
		settle();

		assertThat(pieces()).containsExactly(range(TODAY.minusDays(9), TODAY.minusDays(6)));
		assertThat(standing().sync().firstDay()).isEqualTo(TODAY.minusDays(9));
	}

	@Test
	void anEarlierFirstDaySetWhileASyncRunsIsFetchedByIt() {
		connected(TODAY.minusDays(5));

		whileWaiting(request -> true, () -> this.sync.goBackTo(TODAY.minusDays(9)).block());

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY),
				range(TODAY.minusDays(9), TODAY.minusDays(6)));
	}

	@ParameterizedTest
	@CsvSource({ "Europe/Berlin, 2026-12-29", "America/Los_Angeles, 2026-12-29", "Europe/Berlin, 2027-03-28",
			"Europe/Berlin, 2026-10-25", "America/Los_Angeles, 2027-03-14", "America/Los_Angeles, 2026-11-01" })
	void oneMorningSyncFromSevenOn(String zone, LocalDate day) {
		this.zone = ZoneId.of(zone);
		at(day.minusDays(1), "12:00");
		this.control.connect(KEY, day.plusDays(100), day.minusDays(2)).block();
		look();
		mark();

		look(day, "06:59");
		assertThat(sent()).isEmpty();
		look(day, "07:00");
		assertThat(pieces()).hasSize(1).first().asString().startsWith(day.minusDays(1) + "/");
		look(day, "07:01");
		look(day, "15:00");
		look(day, "23:59");
		assertThat(pieces()).hasSize(1);
	}

	@Test
	void aServiceThatWasDownAtSevenSyncsAtItsStartAndBeforeSevenItWaits() {
		connected(YESTERDAY);

		restart();
		look(TODAY.plusDays(1), "06:00");
		assertThat(sent()).isEmpty();
		restart();
		look(TODAY.plusDays(1), "10:00");
		assertThat(pieces()).hasSize(1);
	}

	@Test
	void aMissingNightIsAskedForEveryHourUntilNoon() {
		connected(YESTERDAY);
		LocalDate day = TODAY.plusDays(1);
		this.garmin.recorded(each -> each.isBefore(day));
		List<String> asked = new ArrayList<>();
		for (at(day, "06:30"); today().equals(day) && this.now.isBefore(instant("15:00")); this.now = this.now
			.plusSeconds(60)) {
			mark();
			look();
			if (!sent().isEmpty()) {
				asked.add(LocalTime.ofInstant(this.now, this.zone).toString());
			}
		}
		assertThat(asked).containsExactly("07:00", "08:00", "09:00", "10:00", "11:00", "12:00");
	}

	@Test
	void aNightThatComesAtNineEndsTheAsking() {
		connected(YESTERDAY);
		LocalDate day = TODAY.plusDays(1);
		this.garmin.recorded(each -> each.isBefore(day));
		look(day, "07:00");
		look(day, "08:00");
		this.garmin.recorded(each -> !each.isAfter(day));
		look(day, "09:00");
		assertThat(pieces()).hasSize(3);
		look(day, "10:00");
		assertThat(pieces()).hasSize(3);
		assertThat(standing().sync().againAt()).isNull();
	}

	@Test
	void anUnreachableGarminIsAskedAgainAfterAnHour() {
		connected(YESTERDAY);
		Instant worked = standing().sync().lastSyncAt();
		LocalDate day = TODAY.plusDays(1);
		for (WatchKind kind : WatchKind.values()) {
			this.garmin.answer(kind, request -> Response.status(503));
		}
		look(day, "07:00");

		assertThat(trouble()).isEqualTo(Trouble.unreachable);
		assertThat(standing().sync().againAt()).isEqualTo(instant("08:00"));
		assertThat(standing().sync().lastSyncAt()).isEqualTo(worked);
		mark();
		look(day, "07:59");
		assertThat(sent()).isEmpty();

		for (WatchKind kind : WatchKind.values()) {
			this.garmin.answerAsUsual(kind);
		}
		look(day, "08:00");
		assertThat(trouble()).isNull();
		assertThat(standing().sync().lastSyncAt()).isEqualTo(this.now);
	}

	@Test
	void aKindThatFailsIsNamedAndTheOthersAreSaved() {
		this.garmin.answer(WatchKind.hrv, request -> Response.status(500));
		connected(TODAY.minusDays(3));

		assertThat(trouble()).isEqualTo(Trouble.part);
		assertThat(standing().sync().missing()).isEqualTo(Set.of(WatchKind.hrv));
		assertThat(standing().sync().lastSyncAt()).isNull();
		assertThat(standing().sync().againAt()).isEqualTo(instant("11:00"));
		assertThat(saved()).containsOnlyKeys(TODAY, YESTERDAY);
		assertThat(saved().get(YESTERDAY).day().night()).isNotNull();
		assertThat(saved().get(YESTERDAY).day().hrv()).isNull();

		look(TODAY, "10:59");
		assertThat(sent()).isEmpty();
		this.garmin.answerAsUsual(WatchKind.hrv);
		look(TODAY, "11:00");
		assertThat(saved()).hasSize(4);
		assertThat(saved().get(YESTERDAY).day().hrv()).isNotNull();
		assertThat(standing().sync().missing()).isEmpty();
	}

	@Test
	void aRefusedKeyIsNotTriedAgainAndANewOneStartsTheSync(CapturedOutput output) {
		connected(TODAY.minusDays(3));
		this.garmin.endToken();
		this.garmin.exchange(request -> request.authorization().endsWith(OTHER_KEY.value()) ? this.garmin.newToken()
				: Response.status(401));
		LocalDate day = TODAY.plusDays(1);
		look(day, "07:00");
		assertThat(trouble()).isEqualTo(Trouble.refused);
		mark();
		look(day, "12:00");
		look(day.plusDays(1), "09:00");
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "refused");
		assertThat(sent()).isEmpty();

		this.sync.enterKey(OTHER_KEY, day.plusDays(100), null).block();
		settle();

		assertThat(trouble()).isNull();
		assertThat(standing().sync().lastSyncAt()).isEqualTo(this.now);
		assertThat(saved()).hasSize(6);
		assertThat(output.getAll()).contains("The sync ended: refused")
			.doesNotContain(KEY.value(), OTHER_KEY.value(), "fake-token");
	}

	@Test
	void daysOfASilentWatchAreFetchedWithEverySyncUntilItSendsALaterDay() {
		connected(TODAY.minusDays(3));
		this.garmin.recorded(day -> !day.isAfter(TODAY));
		for (int ahead = 1; ahead <= 4; ahead++) {
			look(TODAY.plusDays(ahead), "09:00");
		}
		mark();
		LocalDate day = TODAY.plusDays(5);
		this.garmin.recorded(each -> !each.isAfter(TODAY) || each.equals(day));
		look(day, "09:00");

		assertThat(pieces()).containsExactly(range(day.minusDays(1), day), range(TODAY, day.minusDays(2)));
		assertThat(saved().values().stream().filter(each -> !each.complete())).extracting(SavedDay::date)
			.containsExactly(day);
		mark();
		look(day.plusDays(1), "09:00");
		assertThat(pieces()).hasSize(1);
	}

	@Test
	void aDayTheWatchHasBegunAheadOfTheProfileIsSaved() {
		at(TODAY, "13:30");
		this.garmin.recorded(day -> !day.isAfter(TODAY.plusDays(1)));
		connected(YESTERDAY);
		assertThat(saved()).containsOnlyKeys(YESTERDAY, TODAY, TODAY.plusDays(1));
		assertThat(saved().get(TODAY).complete()).as("not over for the owner").isFalse();

		this.garmin.recorded(day -> !day.isAfter(TODAY));
		start();
		at(TODAY, "13:30");
		connected(YESTERDAY);
		assertThat(saved()).containsOnlyKeys(YESTERDAY, TODAY);
	}

	@Test
	void requestsAtOnceGiveOneRun() {
		connected(YESTERDAY);

		whileWaiting(request -> true, () -> {
			assertThat(standing().running()).isTrue();
			this.sync.syncNow().block();
			this.sync.startWhenDue().block();
			this.sync.syncNow().block();
		});

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY));
		assertThat(standing().running()).isFalse();
	}

	private void nothingIsSavedAfter(Consumer<SyncControl> stop) {
		connected(TODAY.minusDays(3));
		Map<LocalDate, SavedDay> before = saved();
		Instant worked = standing().sync().lastSyncAt();
		this.now = this.now.plusSeconds(60);

		whileWaiting(request -> true, () -> stop.accept(this.control));

		assertThat(saved()).isEqualTo(before);
		assertThat(standing().sync().lastSyncAt()).isEqualTo(worked);
		assertThat(pieces()).hasSize(1);
		mark();
		look(TODAY.plusDays(1), "09:00");
		assertThat(sent()).isEmpty();
	}

	@Test
	void anEraseWhileARunWaitsEndsIt() {
		nothingIsSavedAfter(control -> control.stopForErase(false).block());
		assertThat(standing().sync().stoppedBy()).isEqualTo(StoppedBy.erase);
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "stopped");
	}

	@Test
	void removingTheKeyWhileARunWaitsEndsIt() {
		nothingIsSavedAfter(control -> this.sync.removeKey().block());
		assertThat(standing().sync().connected()).isFalse();
		refusedWith(() -> this.sync.syncNow().block(), NotNow.class, "notConnected");
	}

	@Test
	void aNewKeyWhileARunWaitsEndsItAndBeginsAnother() {
		connected(YESTERDAY);
		CountDownLatch waiting = new CountDownLatch(1);
		CountDownLatch go = new CountDownLatch(1);
		this.garmin.answer(WatchKind.activities, request -> {
			if (waiting.getCount() > 0) {
				waiting.countDown();
				await(go);
				return Response.ok("[" + FakeGarmin.activity(4711, TODAY) + "]");
			}
			return this.garmin.usual(request);
		});
		this.garmin.exchange(request -> this.garmin.newToken());
		this.sync.syncNow().block();
		await(waiting);
		Standing after = this.sync.enterKey(OTHER_KEY, TODAY.plusDays(200), null).block();
		assertThat(after.running()).isTrue();
		assertThat(after.sync().lastDay()).isEqualTo(TODAY.plusDays(200));
		go.countDown();
		settle();

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY), range(YESTERDAY, TODAY));
		assertThat(activityIds()).containsExactlyInAnyOrder(String.valueOf(TODAY.toEpochDay()),
				String.valueOf(YESTERDAY.toEpochDay()));
	}

	@Test
	void aSyncStartedAgainWhileTheOldRunWaitsFetchesAnew() {
		connected(YESTERDAY);

		whileWaiting(request -> true, () -> {
			this.control.stopForErase(false).block();
			assertThat(standing().running()).isFalse();
			this.sync.goBackTo(TODAY.minusDays(2)).block();
		});

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY), range(YESTERDAY, TODAY),
				range(TODAY.minusDays(2), TODAY.minusDays(2)));
	}

	@Test
	void aNewKeyDoesNotStartAStoppedSyncAndConnectingDoes() {
		connected(YESTERDAY);
		this.control.stopForErase(false).block();
		this.garmin.exchange(request -> this.garmin.newToken());

		this.sync.enterKey(OTHER_KEY, TODAY.plusDays(10), null).block();
		settle();
		look(TODAY.plusDays(1), "09:00");
		assertThat(pieces()).isEmpty();
		assertThat(this.states.key().block()).isEqualTo(OTHER_KEY);
		assertThat(standing().sync().stoppedBy()).isEqualTo(StoppedBy.erase);

		connect(TODAY);
		settle();
		assertThat(standing().sync().stoppedBy()).isNull();
		assertThat(pieces()).isNotEmpty();
	}

	@ParameterizedTest
	@ValueSource(ints = { 401, 503 })
	void aKeyThatIsNotAcceptedIsNotSaved(int status) {
		this.garmin.exchange(request -> Response.status(status));

		assertThatThrownBy(() -> connect(YESTERDAY)).isInstanceOf(Problem.class)
			.hasMessage(status == 401 ? "refused" : "unreachable");

		assertThat(this.states.key().blockOptional()).isEmpty();
		assertThat(this.run.running()).isFalse();
	}

	@Test
	void withoutAProfileNothingIsSentAndTheKeyCanGo() {
		connected(YESTERDAY);
		this.zone = null;
		this.now = this.now.plusSeconds(86_400);
		look();
		assertThat(sent()).isEmpty();
		for (Mono<?> asked : List.of(this.sync.standing(), this.sync.syncNow(), this.sync.goBackTo(TODAY),
				this.sync.enterKey(KEY, TODAY, TODAY))) {
			refusedWith(asked::block, NotNow.class, "noZone");
		}
		assertThat(sent()).isEmpty();
		this.sync.removeKey().block();
		assertThat(this.states.key().blockOptional()).isEmpty();
	}

	private void again(LocalDate date) {
		this.sync.fetchAgain(date).block();
	}

	private static String only(LocalDate date) {
		return range(date, date);
	}

	private static Predicate<Request> from(LocalDate date) {
		return request -> request.from().equals(date);
	}

	@Test
	void ae4ADayFetchedAgainIsReplacedAndStaysComplete() {
		connected(TODAY.minusDays(6));
		LocalDate day = TODAY.minusDays(4);
		Map<LocalDate, SavedDay> before = saved();
		Instant worked = standing().sync().lastSyncAt();
		assertThat(activityIds()).hasSize(7).contains(String.valueOf(day.toEpochDay()));
		this.garmin.answer(WatchKind.activities, request -> Response.ok("[]"));
		this.garmin.answer(WatchKind.sleep, request -> Response.ok("[]"));
		this.now = this.now.plusSeconds(60);

		again(day);
		settle();

		assertThat(pieces()).containsExactly(only(day));
		Map<LocalDate, SavedDay> after = saved();
		assertThat(after.get(day).savedAt()).isEqualTo(this.now);
		assertThat(after.get(day).complete()).isTrue();
		assertThat(after.get(day).day().night()).as("a night Garmin no longer has stays")
			.isNotNull()
			.isEqualTo(before.get(day).day().night());
		assertThat(activityIds()).hasSize(6).doesNotContain(String.valueOf(day.toEpochDay()));
		before.remove(day);
		assertThat(after).containsAllEntriesOf(before);
		assertThat(standing().fetching()).isEmpty();
		assertThat(standing().sync().lastSyncAt()).as("today was not fetched").isEqualTo(worked);
	}

	@Test
	void aKindThatFailsForADayFetchedAgainLeavesItOpen() {
		connected(TODAY.minusDays(6));
		LocalDate day = TODAY.minusDays(4);
		this.garmin.answer(WatchKind.hrv, request -> Response.status(500));
		this.now = this.now.plusSeconds(60);

		again(day);
		settle();

		assertThat(trouble()).isEqualTo(Trouble.part);
		assertThat(standing().sync().missing()).isEqualTo(Set.of(WatchKind.hrv));
		assertThat(standing().fetching()).isEmpty();
		assertThat(saved().get(day).complete()).isFalse();
		assertThat(saved().get(day).savedAt()).isEqualTo(this.now);
		assertThat(saved().get(day).day().hrv()).isNotNull();
	}

	@Test
	void aDayFetchedAgainComesBeforeTheNextEarlierPieceOfAFirstFetch() {
		LocalDate firstDay = TODAY.minusDays(70);
		LocalDate day = TODAY.minusDays(10);
		this.control.connect(KEY, TODAY, firstDay).block();

		whileWaiting(from(TODAY.minusDays(32)), () -> {
			again(day);
			assertThat(standing().fetching()).containsExactly(day);
		});

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY), range(TODAY.minusDays(32), TODAY.minusDays(2)),
				only(day), range(TODAY.minusDays(63), TODAY.minusDays(33)), range(firstDay, TODAY.minusDays(64)));
		assertThat(standing().fetching()).isEmpty();
	}

	@Test
	void twoTapsFetchADayOnceAndTwoDaysAreBothFetched() {
		connected(TODAY.minusDays(9));
		LocalDate one = TODAY.minusDays(7);
		LocalDate other = TODAY.minusDays(3);

		whileWaiting(() -> again(one), from(one), () -> {
			again(one);
			again(other);
			again(one);
			assertThat(standing().running()).isTrue();
			assertThat(standing().fetching()).containsExactly(one, other);
		});

		assertThat(pieces()).containsExactly(only(one), only(other));
		assertThat(standing().fetching()).isEmpty();
	}

	@Test
	void aRunThatFailsForgetsTheDaysAskedFor() {
		connected(TODAY.minusDays(9));
		LocalDate day = TODAY.minusDays(7);

		this.garmin.answer(WatchKind.hrv, request -> Response.status(500));

		whileWaiting(() -> again(day), from(day), () -> again(TODAY.minusDays(3)));

		assertThat(trouble()).isEqualTo(Trouble.part);
		assertThat(pieces()).containsExactly(only(day));
		assertThat(standing().fetching()).isEmpty();
	}

	@Test
	void anEraseWhileADayIsFetchedAgainSavesNothingOfIt() {
		connected(TODAY.minusDays(6));
		LocalDate day = TODAY.minusDays(4);
		Map<LocalDate, SavedDay> before = saved();
		this.now = this.now.plusSeconds(60);

		whileWaiting(() -> again(day), from(day), () -> {
			this.control.stopForErase(false).block();
			assertThat(standing().fetching()).isEmpty();
		});

		assertThat(saved()).isEqualTo(before);
		assertThat(standing().fetching()).isEmpty();
		refusedWith(() -> again(day), NotNow.class, "stopped");
	}

	@Test
	void noDayAskedForOutlivesAnEraseAndANewStart() {
		connected(TODAY.minusDays(9));
		LocalDate day = TODAY.minusDays(7);

		whileWaiting(from(YESTERDAY), () -> {
			again(day);
			assertThat(standing().fetching()).containsExactly(day);
			this.control.stopForErase(false).block();
			this.sync.goBackTo(TODAY.minusDays(2)).block();
			assertThat(standing().fetching()).isEmpty();
		});

		assertThat(pieces()).containsExactly(range(YESTERDAY, TODAY), range(YESTERDAY, TODAY));
		assertThat(standing().fetching()).isEmpty();
	}

	@Test
	void aSyncAskedForWhileADayIsFetchedAgainStillFetchesToday() {
		connected(TODAY.minusDays(6));
		LocalDate day = TODAY.minusDays(4);
		this.now = this.now.plusSeconds(60);

		whileWaiting(() -> again(day), from(day), () -> this.sync.syncNow().block());

		assertThat(pieces()).containsExactly(only(day), range(YESTERDAY, TODAY));
		assertThat(standing().sync().lastSyncAt()).isEqualTo(this.now);
	}

	@Test
	void aSyncAskedForRightAfterADayStillFetchesToday() {
		connected(TODAY.minusDays(6));
		LocalDate day = TODAY.minusDays(4);

		again(day);
		this.sync.syncNow().block();
		settle();

		assertThat(pieces()).containsExactlyInAnyOrder(only(day), range(YESTERDAY, TODAY));
	}

	/** The daily reports of the days before hold no readings; the nights are there. */
	private void noReadingsBefore(LocalDate day) {
		this.garmin.answer(WatchKind.bodyBattery,
				request -> Response.ok(FakeGarmin.list(request.from().datesUntil(request.to().plusDays(1)).toList(),
						each -> each.isBefore(day) ? FakeGarmin.bodyBatteryWithoutReadings(each)
								: FakeGarmin.bodyBattery(each))));
	}

	private BodyBattery battery(LocalDate date) {
		return saved().get(date).day().bodyBattery();
	}

	@Test
	void nightsWithoutReadingsGetTheValuesGarminGivesForTheDay() {
		noReadingsBefore(TODAY.minusDays(5));
		connected(TODAY.minusDays(40));

		assertThat(trouble()).isNull();
		assertThat(battery(TODAY)).isEqualTo(new BodyBattery(20, 75));
		assertThat(battery(TODAY.minusDays(5))).as("only its evening has no reading").isEqualTo(new BodyBattery(21, 75));
		assertThat(battery(TODAY.minusDays(6))).isEqualTo(new BodyBattery(21, 74));
		assertThat(battery(TODAY.minusDays(40))).as("the evening before the first day").isEqualTo(new BodyBattery(21, 74));
	}

	private void noValues() {
		noReadingsBefore(LocalDate.MAX);
		this.garmin.answerSingleDay(request -> Response.ok(FakeGarmin.singleDay(request.from(), "null")));
		this.garmin.answer(WatchKind.restingHeartRate, request -> Response
			.ok(this.garmin.usual(request).body().replace("\"endOfDayValue\":21", "\"endOfDayValue\":null")));
	}

	private List<LocalDate> singleDays() {
		return sent().stream().filter(Request::singleDay).map(Request::from).toList();
	}

	private static List<LocalDate> newestFirst(LocalDate newest, int days) {
		return newest.minusDays(days - 1).datesUntil(newest.plusDays(1)).toList().reversed();
	}

	@Test
	void nightsSavedBeforeAreAskedForOnceAfterEverythingElseAndNeverAgain() {
		noValues();
		connected(TODAY.minusDays(40));
		this.days.save(saved().values()
			.stream()
			.map(day -> new SavedDay(day.day(), day.watchData(), day.complete(), day.savedAt(), false))
			.toList()).block();
		Map<LocalDate, SavedDay> before = saved();
		mark();

		this.sync.syncNow().block();
		settle();

		assertThat(singleDays()).containsExactlyElementsOf(newestFirst(TODAY, 41));
		assertThat(sent().subList(0, 5)).as("today and yesterday first").noneMatch(Request::singleDay);
		assertThat(trouble()).isNull();
		assertThat(saved().values()).filteredOn(day -> !day.complete())
			.extracting(SavedDay::date)
			.containsExactly(TODAY);
		assertThat(saved().get(TODAY.minusDays(9)).day()).isEqualTo(before.get(TODAY.minusDays(9)).day());
		assertThat(saved().get(TODAY.minusDays(9)).savedAt()).isEqualTo(before.get(TODAY.minusDays(9)).savedAt());

		mark();
		restart();
		this.sync.syncNow().block();
		settle();
		assertThat(singleDays()).as("today is not over, so it may still come").containsExactly(TODAY);
		mark();
		look(TODAY.plusDays(1), "09:00");
		assertThat(singleDays()).containsExactly(TODAY.plusDays(1), TODAY);
		mark();
		look(TODAY.plusDays(2), "09:00");
		assertThat(singleDays()).containsExactly(TODAY.plusDays(2), TODAY.plusDays(1));
	}

	@Test
	void tooManySingleDaysKeepWhatWasReadAndTheNextSyncBeginsWithLastNight() {
		noReadingsBefore(LocalDate.MAX);
		LocalDate limit = TODAY.minusDays(10);
		this.garmin.answerSingleDay(request -> request.from().equals(limit) ? Response.tooMany("1200")
				: this.garmin.usual(request));
		connected(TODAY.minusDays(20));

		assertThat(trouble()).isEqualTo(Trouble.limited);
		assertThat(standing().sync().againAt()).isEqualTo(this.now.plusSeconds(1200));
		assertThat(standing().sync().lastSyncAt()).as("everything else came whole").isEqualTo(this.now);
		assertThat(saved()).hasSize(21);
		assertThat(battery(limit.plusDays(1))).isEqualTo(new BodyBattery(21, 74));
		assertThat(battery(limit)).isEqualTo(new BodyBattery(21, null));
		look(TODAY, "10:19");
		assertThat(sent()).isEmpty();

		LocalDate day = TODAY.plusDays(1);
		look(day, "07:00");

		assertThat(pieces().getFirst()).startsWith(range(TODAY, day));
		assertThat(saved().get(day).day().night()).as("last night, although Garmin asks to wait again").isNotNull();
		assertThat(trouble()).isEqualTo(Trouble.limited);
		mark();
		this.garmin.answerSingleDay(this.garmin::usual);
		look(day, "07:20");
		assertThat(singleDays()).containsExactlyElementsOf(newestFirst(limit, 11));
		assertThat(trouble()).isNull();
		assertThat(battery(TODAY.minusDays(20))).isEqualTo(new BodyBattery(21, 74));
	}

	@Test
	void singleDaysThatFailAreNoTroubleAndAreAskedForAgainWithTheNextSync() {
		noReadingsBefore(LocalDate.MAX);
		this.garmin.answerSingleDay(request -> Response.status(500));
		connected(TODAY.minusDays(40));

		assertThat(trouble()).isNull();
		assertThat(standing().sync().missing()).isEmpty();
		assertThat(standing().sync().lastSyncAt()).isEqualTo(this.now);
		assertThat(this.garmin.singleDays()).as("three in a row end the asking").hasSize(3);
		assertThat(battery(TODAY.minusDays(5))).as("the evening is another answer").isEqualTo(new BodyBattery(21, null));

		this.garmin.answerSingleDay(this.garmin::usual);
		this.sync.syncNow().block();
		settle();
		assertThat(singleDays()).hasSize(41);
		assertThat(battery(TODAY.minusDays(40))).isEqualTo(new BodyBattery(21, 74));
	}

	@Test
	void aValueThatWasFilledInStaysWhenItsDayIsReadAgain() {
		noReadingsBefore(LocalDate.MAX);
		connected(TODAY.minusDays(3));
		this.sync.syncNow().block();
		settle();

		assertThat(singleDays()).isEmpty();
		assertThat(battery(TODAY)).isEqualTo(new BodyBattery(21, 74));
		assertThat(battery(YESTERDAY)).isEqualTo(new BodyBattery(21, 74));
	}

	@Test
	void aDayAskedForWhileSingleDaysAreReadComesBeforeTheNextOfThemAndKeepsItsBattery() {
		noReadingsBefore(LocalDate.MAX);
		LocalDate day = TODAY.minusDays(4);
		this.garmin.answerSingleDay(request -> {
			if (request.from().equals(TODAY)) {
				again(day);
			}
			return this.garmin.usual(request);
		});
		connected(TODAY.minusDays(40));

		List<Request> all = this.garmin.requests();
		List<Request> dayAgain = all.stream()
			.filter(request -> request.kind() == WatchKind.sleep && only(day).equals(range(request.from(), request.to())))
			.toList();
		assertThat(dayAgain).hasSize(1);
		assertThat(all.subList(0, all.indexOf(dayAgain.getFirst()))).filteredOn(Request::singleDay).hasSize(31);
		assertThat(this.garmin.singleDays()).containsExactlyElementsOf(newestFirst(TODAY, 41));
		assertThat(battery(day)).isEqualTo(new BodyBattery(21, 74));
		assertThat(standing().fetching()).isEmpty();
		assertThat(trouble()).isNull();
	}

	@Test
	void aStopWhileSingleDaysAreReadSavesNoneOfThem() {
		noReadingsBefore(LocalDate.MAX);
		this.garmin.answerSingleDay(request -> {
			this.control.stopForErase(false).block();
			return this.garmin.usual(request);
		});
		connected(YESTERDAY);

		assertThat(saved().values()).extracting(day -> day.day().bodyBattery()).containsOnlyNulls();
		assertThat(standing().sync().stoppedBy()).isEqualTo(StoppedBy.erase);
	}

	@Test
	void anErrorOfTheServiceEndsTheRunAndRestsForAnHour() {
		connected(YESTERDAY);
		LocalDate day = TODAY.plusDays(1);
		at(day, "07:00");
		SyncGate gate = new SyncGate(this.states);
		WatchRecords records = new WatchRecords(this.days, this.activities, gate, this.clock);
		int[] reads = { 0 };
		GarminClient client = new GarminClient(this.garmin.url(), JsonMapper.builder().build()) {

			@Override
			public Mono<Answer> read(WatchKey key, LocalDate from, LocalDate to, LocalDate today) {
				reads[0]++;
				return Mono.error(new IllegalStateException("broken"));
			}

		};
		this.run = new SyncRun(this.control, gate, records, client, () -> Mono.just(BERLIN), this.clock, Duration.ZERO);
		this.sync = new SyncService(this.control, this.run, records, client, () -> Mono.just(BERLIN), this.clock);

		look();
		look(day, "07:59");
		assertThat(reads[0]).isEqualTo(1);
		look(day, "08:00");
		assertThat(reads[0]).isEqualTo(2);
	}

}
