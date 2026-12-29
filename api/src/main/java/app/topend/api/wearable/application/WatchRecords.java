package app.topend.api.wearable.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.wearable.application.SyncGate.Pass;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.application.port.out.WatchSource.Gap;
import app.topend.api.wearable.application.port.out.WatchSource.Levels;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKind;
import app.topend.api.wearable.domain.WatchReading;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Keeps every night and activity once, however often its day is read (R38, R117). */
@Service
public class WatchRecords {

	private final WatchDayStore days;

	private final ActivityStore activities;

	private final SyncGate gate;

	private final Clock clock;

	@Autowired
	public WatchRecords(WatchDayStore days, ActivityStore activities, SyncGate gate) {
		this(days, activities, gate, Clock.systemUTC());
	}

	public WatchRecords(WatchDayStore days, ActivityStore activities, SyncGate gate, Clock clock) {
		this.days = days;
		this.activities = activities;
		this.gate = gate;
		this.clock = clock;
	}

	/**
	 * What was read for a range of days.
	 *
	 * @param today the day in the owner's zone; a later one is saved only when the watch has begun it
	 */
	public record Piece(LocalDate from, LocalDate to, LocalDate today, WatchReading reading) {
	}

	/** Answers false, and saves nothing, when the sync was stopped or its key changed since. */
	public Mono<Boolean> save(Pass pass, Piece piece) {
		return this.gate.write(pass, Mono.defer(() -> {
			Instant now = this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
			return Mono
				.zip(this.days.between(piece.from(), piece.to()).collectMap(SavedDay::date),
						this.days.watchDataAfter(piece.to()))
				.flatMap(saved -> saveActivities(piece, now)
					.then(this.days.save(merged(piece, saved.getT1(), saved.getT2(), now))));
		}));
	}

	/**
	 * Adds Body Battery to days between, where they have none. Answers false, and saves nothing, when the
	 * sync was stopped or its key changed since.
	 */
	public Mono<Boolean> addBattery(Pass pass, LocalDate from, LocalDate to, Levels levels) {
		return this.gate.write(pass, Mono.defer(() -> this.days.between(from, to)
			.filter(day -> levels.found().containsKey(day.date()) || levels.answered().contains(day.date()))
			.map(day -> day.withBattery(levels.found().get(day.date()), levels.answered().contains(day.date())))
			.collectList()
			.flatMap(this.days::save)));
	}

	/** Runs before the days are saved: a stop in between leaves them to be read again. */
	private Mono<Void> saveActivities(Piece piece, Instant now) {
		if (piece.reading().failed().contains(WatchKind.activities)) {
			return Mono.empty();
		}
		List<Activity> read = piece.reading().activities();
		return this.activities.save(read.stream().map(activity -> new SavedActivity(activity, now)).toList())
			.then(this.activities.removeOthers(piece.from(), piece.to(),
					read.stream().map(Activity::id).collect(Collectors.toSet())));
	}

	private static Collection<SavedDay> merged(Piece piece, Map<LocalDate, SavedDay> saved,
			boolean watchDataAfter, Instant now) {
		WatchReading reading = piece.reading();
		Set<WatchKind> failed = reading.failed();
		Map<LocalDate, WatchDay> read = reading.days()
			.stream()
			.collect(Collectors.toMap(WatchDay::date, Function.identity()));
		LocalDate latest = watchDataAfter ? LocalDate.MAX
				: reading.daysWithWatchData().stream().max(Comparator.naturalOrder()).orElse(LocalDate.MIN);
		return piece.from()
			.datesUntil(piece.to().plusDays(1))
			.filter(date -> !date.isAfter(piece.today()) || begun(date, reading))
			.map(date -> {
				SavedDay before = saved.getOrDefault(date, SavedDay.none(date));
				return before.readAgain(read.getOrDefault(date, WatchDay.empty(date)), failed,
						failed.contains(WatchKind.restingHeartRate) ? before.watchData()
								: reading.daysWithWatchData().contains(date),
						date.isBefore(piece.today()) && failed.isEmpty() && date.isBefore(latest), now);
			})
			.toList();
	}

	private static boolean begun(LocalDate date, WatchReading reading) {
		return reading.daysWithWatchData().contains(date)
				|| reading.days().stream().anyMatch(day -> day.date().equals(date))
				|| reading.activities().stream().anyMatch(activity -> activity.day().equals(date));
	}

	/** Whether a night or an activity is saved. */
	public Mono<Boolean> any() {
		return this.days.anyNight().flatMap(night -> night ? Mono.just(true) : this.activities.any());
	}

	/** Whether the night that ended on the day is saved. */
	public Mono<Boolean> hasNight(LocalDate date) {
		return this.days.between(date, date).any(day -> day.day().night() != null);
	}

	/** The saved days that are not complete, newest first. */
	public Flux<LocalDate> incomplete() {
		return this.days.incomplete();
	}

	/** What the saved nights lack of Body Battery and was not asked for yet, newest first. */
	public Flux<Gap> batteryGaps(LocalDate today) {
		return this.days.withoutBattery(today).map(day -> {
			BodyBattery battery = day.day().bodyBattery();
			return new Gap(day.date(), battery == null || battery.atBedtime() == null,
					battery == null || battery.onWaking() == null);
		});
	}

	/** The days from the first one on that were never saved, newest first. */
	public Flux<LocalDate> neverSaved(LocalDate firstDay, LocalDate today) {
		return this.days.dates(firstDay, today)
			.collect(Collectors.toSet())
			.flatMapMany(saved -> Flux
				.fromStream(() -> Stream.iterate(today, date -> !date.isBefore(firstDay), date -> date.minusDays(1)))
				.filter(date -> !saved.contains(date)));
	}

}
