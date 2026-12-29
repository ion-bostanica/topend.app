package app.topend.api.wearable.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

import app.topend.api.wearable.application.SyncGate.Pass;
import app.topend.api.wearable.application.WatchRecords.Piece;
import app.topend.api.wearable.application.port.out.OwnerZone;
import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.application.port.out.WatchSource.Gap;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.End;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchKind;
import app.topend.api.wearable.domain.WatchReading;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * The one run of the sync (R120). It fetches piece by piece: today and yesterday, then the days asked
 * for by their date (R125), then the earlier days that are not complete, then the days that were never
 * saved, then the Body Battery that saved nights lack, newest first. Before each piece it looks again
 * at what was asked for meanwhile. Logs hold no key and no value of a day.
 */
@Component
public class SyncRun {

	static final LocalTime MORNING = LocalTime.of(7, 0);

	private static final Logger log = LoggerFactory.getLogger(SyncRun.class);

	private static final int DAYS_PER_PIECE = 31;

	private static final Duration PAUSE = Duration.ofSeconds(2);

	private static final Duration WAIT = Duration.ofHours(1);

	/** The first zone on earth to begin a day. */
	private static final ZoneOffset EARLIEST_ZONE = ZoneOffset.ofHours(14);

	enum Wish {

		/** A whole sync; it joins the running one while that has not saved today yet. */
		sync,
		/** Only the days that were never saved; a running sync comes to them by itself. */
		earlierDays,
		/** A whole sync after a change that ended the running one. */
		restart

	}

	private enum Next {

		goOn, nothingLeft, ended

	}

	/** What one wish still has to do. */
	private static final class Round {

		private final Set<LocalDate> fetched = new HashSet<>();

		private final Set<LocalDate> batteryAsked = new HashSet<>();

		private boolean batteryDone;

		private Pass pass;

		private boolean todayFetched;

		private boolean worked;

		private LocalDate morningOf;

		private Round(Wish wish) {
			this.todayFetched = wish == Wish.earlierDays;
			this.worked = wish == Wish.earlierDays;
		}

	}

	/** @param again whether it is a day asked for by its date */
	private record Range(LocalDate from, LocalDate to, boolean again) {

		private Range(LocalDate from, LocalDate to) {
			this(from, to, false);
		}

	}

	private final SyncControl control;

	private final SyncGate gate;

	private final WatchRecords records;

	private final WatchSource source;

	private final OwnerZone zones;

	private final Clock clock;

	private final Duration pause;

	private boolean running;

	private Wish wish;

	/** The days asked for by their date and not saved since, in the order they were asked for. */
	private final Set<LocalDate> again = new LinkedHashSet<>();

	private Round round;

	private long wishes;

	private boolean pauseDue;

	private volatile Instant waitUntil = Instant.MIN;

	private volatile Instant restUntil = Instant.MIN;

	@Autowired
	public SyncRun(SyncControl control, SyncGate gate, WatchRecords records, WatchSource source, OwnerZone zones) {
		this(control, gate, records, source, zones, Clock.systemUTC(), PAUSE);
	}

	public SyncRun(SyncControl control, SyncGate gate, WatchRecords records, WatchSource source, OwnerZone zones,
			Clock clock, Duration pause) {
		this.control = control;
		this.gate = gate;
		this.records = records;
		this.source = source;
		this.zones = zones;
		this.clock = clock;
		this.pause = pause;
	}

	synchronized boolean running() {
		return this.running;
	}

	synchronized List<LocalDate> fetchingAgain() {
		return List.copyOf(this.again);
	}

	/** Whether the maker asked to wait. */
	boolean waits() {
		return this.clock.instant().isBefore(this.waitUntil);
	}

	void waitUntil(Instant until) {
		this.waitUntil = until;
	}

	/** Whether the last run broke off by an error of the service less than an hour ago. */
	boolean rests() {
		return this.clock.instant().isBefore(this.restUntil);
	}

	/** The state with a wait it does not hold itself, such as one named while a key was checked. */
	SyncState withWait(SyncState state) {
		if (!waits() || !state.connected() || state.stopped() || state.trouble() == Trouble.refused) {
			return state;
		}
		return new SyncState(true, state.lastDay(), state.firstDay(), null, Trouble.limited, Set.of(), this.waitUntil,
				state.lastSyncAt(), state.morningOf());
	}

	/** Fetches one day anew; a run that is under way takes it before its next earlier piece. */
	void askAgain(LocalDate date) {
		synchronized (this) {
			this.again.add(date);
			ask(Wish.earlierDays);
		}
	}

	void ask(Wish asked) {
		synchronized (this) {
			this.wishes++;
			if (asked == Wish.restart) {
				this.again.clear();
			}
			if (asked == Wish.restart || !this.running || asked == Wish.sync && joinsNothing()) {
				this.wish = asked;
			}
			if (this.running) {
				return;
			}
			this.running = true;
			this.pauseDue = false;
		}
		step().expand(goesOn -> goesOn ? step() : Mono.empty())
			.subscribeOn(Schedulers.boundedElastic())
			.subscribe();
	}

	/** Whether today is neither still to be fetched by the running sync nor by the next one. */
	private boolean joinsNothing() {
		return this.wish == Wish.earlierDays || this.wish == null && this.round != null && this.round.todayFetched;
	}

	/** Answers whether the run goes on. */
	private Mono<Boolean> step() {
		return Mono.defer(() -> {
			Round now;
			long seen;
			synchronized (this) {
				if (this.wish != null) {
					this.round = new Round(this.wish);
					this.wish = null;
				}
				now = this.round;
				seen = this.wishes;
			}
			return work(now).onErrorResume(error -> {
				log.error("The sync broke off: {}", error.getClass().getName());
				this.restUntil = this.clock.instant().plus(WAIT);
				return Mono.just(Next.ended);
			}).map(next -> goesOn(next, seen));
		});
	}

	private synchronized boolean goesOn(Next next, long seen) {
		if (next == Next.goOn || this.wish == Wish.restart || next == Next.nothingLeft && this.wishes != seen) {
			return true;
		}
		this.wish = null;
		this.again.clear();
		this.round = null;
		this.running = false;
		return false;
	}

	private Mono<Next> work(Round round) {
		return this.zones.zone()
			.flatMap(zone -> this.gate.pass()
				.filter(pass -> round.pass == null || round.pass.equals(pass))
				.flatMap(pass -> {
					round.pass = pass;
					return next(round, this.clock.instant().atZone(zone));
				}))
			.defaultIfEmpty(Next.ended);
	}

	private Mono<Next> next(Round round, ZonedDateTime now) {
		LocalDate today = now.toLocalDate();
		return this.control.state().flatMap(state -> {
			if (!round.todayFetched) {
				round.morningOf = now.toLocalTime().isBefore(MORNING) ? null : today;
				LocalDate yesterday = today.minusDays(1);
				LocalDate from = state.firstDay().isAfter(yesterday) ? today : yesterday;
				return fetch(round, new Range(from, LocalDate.ofInstant(now.toInstant(), EARLIEST_ZONE)), today);
			}
			List<LocalDate> again = fetchingAgain();
			if (!again.isEmpty()) {
				return fetch(round, new Range(again.getFirst(), again.getFirst(), true), today);
			}
			if (round.worked) {
				return newest(round, this.records.neverSaved(state.firstDay(), today).collectList())
					.flatMap(range -> fetch(round, range, today))
					.switchIfEmpty(Mono.defer(() -> addBattery(round, today)));
			}
			return newest(round, this.records.incomplete().collectList())
				.flatMap(range -> fetch(round, range, today))
				.switchIfEmpty(Mono.defer(() -> worked(round, now)));
		});
	}

	/** The newest days without a gap, at most one piece; a day is fetched once in a round. */
	private static Mono<Range> newest(Round round, Mono<List<LocalDate>> newestFirst) {
		return newestFirst.mapNotNull(all -> {
			List<LocalDate> left = all.stream().filter(date -> !round.fetched.contains(date)).toList();
			if (left.isEmpty()) {
				return null;
			}
			int length = 1;
			while (length < left.size() && length < DAYS_PER_PIECE
					&& left.get(length).equals(left.get(length - 1).minusDays(1))) {
				length++;
			}
			return new Range(left.get(length - 1), left.getFirst());
		});
	}

	private Mono<Next> fetch(Round round, Range range, LocalDate today) {
		if (this.pauseDue) {
			this.pauseDue = false;
			return Mono.delay(this.pause).thenReturn(Next.goOn);
		}
		Mono<WatchSource.Answer> answer = waits() ? Mono.just(new WatchSource.Limited(this.waitUntil))
				: this.source.read(round.pass.key(), range.from(), range.to(), today);
		return answer.flatMap(read -> switch (read) {
			case WatchSource.Read piece -> save(round, range, today, piece.reading());
			case WatchSource.Refused refused -> failed(round, Trouble.refused, Set.of(), null);
			case WatchSource.Unreachable unreachable -> failed(round, Trouble.unreachable, Set.of(), inAnHour());
			case WatchSource.Limited limited -> {
				this.waitUntil = limited.until();
				yield failed(round, Trouble.limited, Set.of(), limited.until());
			}
		});
	}

	private Mono<Next> save(Round round, Range range, LocalDate today, WatchReading reading) {
		return this.records.save(round.pass, new Piece(range.from(), range.to(), today, reading)).flatMap(saved -> {
			if (!saved) {
				return Mono.just(Next.ended);
			}
			if (!reading.failed().isEmpty()) {
				return failed(round, Trouble.part, reading.failed(), inAnHour());
			}
			range.from().datesUntil(range.to().plusDays(1)).forEach(round.fetched::add);
			this.pauseDue = true;
			synchronized (this) {
				round.todayFetched = true;
				if (range.again()) {
					this.again.remove(range.from());
				}
			}
			return Mono.just(Next.goOn);
		});
	}

	/** A failure here is no trouble of the sync: everything else came whole. */
	private Mono<Next> addBattery(Round round, LocalDate today) {
		if (round.batteryDone) {
			return Mono.just(Next.nothingLeft);
		}
		return this.records.batteryGaps(today)
			.filter(gap -> !round.batteryAsked.contains(gap.date()))
			.collectList()
			.flatMap(left -> {
				if (left.isEmpty()) {
					return Mono.just(Next.nothingLeft);
				}
				if (this.pauseDue) {
					this.pauseDue = false;
					return Mono.delay(this.pause).thenReturn(Next.goOn);
				}
				if (waits()) {
					return failed(round, Trouble.limited, Set.of(), this.waitUntil);
				}
				LocalDate newest = left.getFirst().date();
				List<Gap> gaps = left.stream()
					.takeWhile(gap -> gap.date().isAfter(newest.minusDays(DAYS_PER_PIECE)))
					.toList();
				return this.source.levels(round.pass.key(), gaps).flatMap(levels -> saveBattery(round, gaps, levels));
			});
	}

	private Mono<Next> saveBattery(Round round, List<Gap> gaps, WatchSource.Levels levels) {
		return this.records.addBattery(round.pass, gaps.getLast().date(), gaps.getFirst().date(), levels)
			.flatMap(saved -> {
				if (!saved) {
					return Mono.just(Next.ended);
				}
				gaps.forEach(gap -> round.batteryAsked.add(gap.date()));
				this.pauseDue = true;
				return switch (levels.ended()) {
					case null -> Mono.just(Next.goOn);
					case WatchSource.Limited limited -> {
						this.waitUntil = limited.until();
						yield failed(round, Trouble.limited, Set.of(), limited.until());
					}
					case WatchSource.Refused refused -> failed(round, Trouble.refused, Set.of(), null);
					case WatchSource.Unreachable unreachable -> {
						round.batteryDone = true;
						yield Mono.just(Next.nothingLeft);
					}
					case WatchSource.Read read -> throw new IllegalStateException("levels end with no reading");
				};
			});
	}

	private Instant inAnHour() {
		return this.clock.instant().plus(WAIT);
	}

	private Mono<Next> failed(Round round, Trouble trouble, Set<WatchKind> missing, Instant againAt) {
		log.warn("The sync ended: {} {}", trouble, missing);
		return this.control.ended(round.pass, new End(trouble, missing, againAt, null, round.morningOf))
			.thenReturn(Next.ended);
	}

	/** What was asked for came whole; a first fetch goes on behind it. */
	private Mono<Next> worked(Round round, ZonedDateTime now) {
		LocalDate today = now.toLocalDate();
		return this.records.hasNight(today)
			.flatMap(night -> this.control.ended(round.pass, new End(null, Set.of(), night ? null : nextAsk(now),
					now.toInstant().truncatedTo(ChronoUnit.MILLIS), round.morningOf)))
			.map(saved -> {
				round.worked = true;
				return saved ? Next.goOn : Next.ended;
			});
	}

	/** Last night is asked for at every full hour from the morning's sync until noon (R114). */
	private static Instant nextAsk(ZonedDateTime now) {
		ZonedDateTime next = now.truncatedTo(ChronoUnit.HOURS).plusHours(1);
		return now.toLocalTime().isBefore(MORNING) || next.toLocalTime().isAfter(LocalTime.NOON) ? null
				: next.toInstant();
	}

}
