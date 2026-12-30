package app.topend.api.wearable.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;
import java.util.Optional;

import app.topend.api.wearable.application.SyncRun.Wish;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.application.port.out.OwnerZone;
import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchKey;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

@Service
public class SyncService implements SyncUseCase {

	private static final LocalDate EARLIEST = LocalDate.of(2000, 1, 1);

	private static final int LONGEST_KEY_DAYS = 366;

	private final SyncControl control;

	private final SyncRun run;

	private final WatchRecords records;

	private final WatchSource source;

	private final OwnerZone zones;

	private final Clock clock;

	@Autowired
	public SyncService(SyncControl control, SyncRun run, WatchRecords records, WatchSource source, OwnerZone zones) {
		this(control, run, records, source, zones, Clock.systemUTC());
	}

	public SyncService(SyncControl control, SyncRun run, WatchRecords records, WatchSource source, OwnerZone zones,
			Clock clock) {
		this.control = control;
		this.run = run;
		this.records = records;
		this.source = source;
		this.zones = zones;
		this.clock = clock;
	}

	/** @param reachedDay null when none is open, or when it has saved nothing yet */
	private record FirstFetch(boolean open, LocalDate reachedDay) {

		static final FirstFetch NONE = new FirstFetch(false, null);

	}

	@Override
	public Mono<Standing> standing() {
		return zone().flatMap(this::standing);
	}

	@Override
	public Mono<WhyStopped> whyStopped() {
		return this.control.state().flatMap(state -> {
			if (state.stoppedBy() == StoppedBy.erase) {
				return this.records.any()
					.flatMap(any -> any ? Mono.justOrEmpty(whyStopped(state)) : Mono.just(WhyStopped.erased));
			}
			return Mono.justOrEmpty(whyStopped(state));
		});
	}

	private static Optional<WhyStopped> whyStopped(SyncState state) {
		if (!state.connected()) {
			return Optional.of(WhyStopped.notConnected);
		}
		if (state.stopped()) {
			return Optional.of(WhyStopped.stopped);
		}
		return state.trouble() == Trouble.refused ? Optional.of(WhyStopped.keyRefused) : Optional.empty();
	}

	/** Looks at the run before the state, so that a run that has ended comes with how it ended. */
	private Mono<Standing> standing(ZoneId zone) {
		LocalDate today = today(zone);
		boolean running = this.run.running();
		List<LocalDate> fetching = running ? this.run.fetchingAgain() : List.of();
		return state().flatMap(state -> Mono.zip(firstFetch(state, today), this.records.any()).map(found -> {
			boolean on = state.connected() && !state.stopped();
			return new Standing(today, zone, state, found.getT1().reachedDay(), running && on,
					on ? fetching : List.of(), found.getT2());
		}));
	}

	private Mono<ZoneId> zone() {
		return this.zones.zone().switchIfEmpty(Mono.error(() -> new NotNow("noZone")));
	}

	private LocalDate today(ZoneId zone) {
		return LocalDate.ofInstant(this.clock.instant(), zone);
	}

	private Mono<SyncState> state() {
		return this.control.state().map(this.run::withWait);
	}

	/** Worked out from the days without a record, so that it survives a restart. */
	private Mono<FirstFetch> firstFetch(SyncState state, LocalDate today) {
		LocalDate yesterday = today.minusDays(1);
		if (!state.connected() || state.stopped() || !state.firstDay().isBefore(yesterday)) {
			return Mono.just(FirstFetch.NONE);
		}
		return this.records.neverSaved(state.firstDay(), yesterday)
			.collectList()
			.map(missing -> missing.stream()
				.filter(date -> date.isBefore(yesterday))
				.findFirst()
				.map(newest -> new FirstFetch(true,
						missing.contains(newest.plusDays(1)) ? null : newest.plusDays(1)))
				.orElse(FirstFetch.NONE));
	}

	@Override
	public Mono<Standing> enterKey(WatchKey key, LocalDate lastDay, LocalDate firstDay) {
		return zone().flatMap(zone -> state().flatMap(state -> {
			LocalDate today = today(zone);
			if (key.value().isEmpty()) {
				return Mono.error(new Invalid("key"));
			}
			if (lastDay == null || lastDay.isBefore(today) || lastDay.isAfter(today.plusDays(LONGEST_KEY_DAYS))) {
				return Mono.error(new Invalid("lastDay"));
			}
			if (firstDay == null ? !state.connected() : !possible(firstDay, today)) {
				return Mono.error(new Invalid("firstDay"));
			}
			return accepted(key, state)
				.then(Mono.defer(() -> firstDay == null ? this.control.replaceKey(key, lastDay)
						: this.control.connect(key, lastDay, firstDay)))
				.then(Mono.defer(this.control::state))
				.doOnNext(saved -> {
					if (!saved.stopped()) {
						this.run.ask(Wish.restart);
					}
				})
				.then(Mono.defer(() -> standing(zone)));
		}));
	}

	private static boolean possible(LocalDate firstDay, LocalDate today) {
		return firstDay != null && !firstDay.isAfter(today) && !firstDay.isBefore(EARLIEST);
	}

	/** While the maker asks to wait not even a key is sent (R116). */
	private Mono<Void> accepted(WatchKey key, SyncState state) {
		if (waits(state) || this.run.waits()) {
			return Mono.error(new Unreachable());
		}
		return this.source.check(key).flatMap(check -> switch (check) {
			case WatchSource.Accepted accepted -> Mono.empty();
			case WatchSource.Refused refused -> Mono.error(new Invalid("refused"));
			case WatchSource.Unreachable unreachable -> Mono.error(new Unreachable());
			case WatchSource.Limited limited -> {
				this.run.waitUntil(limited.until());
				yield Mono.error(new Unreachable());
			}
		});
	}

	private boolean waits(SyncState state) {
		return state.trouble() == Trouble.limited && state.againAt() != null
				&& this.clock.instant().isBefore(state.againAt());
	}

	@Override
	public Mono<Void> removeKey() {
		return this.control.removeKey();
	}

	@Override
	public Mono<Standing> goBackTo(LocalDate firstDay) {
		return zone().flatMap(zone -> state().flatMap(state -> {
			if (!state.connected()) {
				return Mono.error(new NotNow("notConnected"));
			}
			if (!possible(firstDay, today(zone)) || !state.stopped() && !firstDay.isBefore(state.firstDay())) {
				return Mono.error(new Invalid("firstDay"));
			}
			return this.control.start(firstDay).then(Mono.defer(() -> {
				if (state.trouble() != Trouble.refused && !waits(state)) {
					this.run.ask(state.stopped() ? Wish.restart : Wish.earlierDays);
				}
				return standing(zone);
			}));
		}));
	}

	@Override
	public Mono<Standing> syncNow() {
		return zone().flatMap(zone -> stateToFetchIn().flatMap(state -> {
			this.run.ask(Wish.sync);
			return standing(zone);
		}));
	}

	@Override
	public Mono<Standing> fetchAgain(LocalDate date) {
		return zone().flatMap(zone -> stateToFetchIn().flatMap(state -> {
			if (date.isAfter(today(zone)) || date.isBefore(state.firstDay())) {
				return Mono.error(new Invalid("date"));
			}
			this.run.askAgain(date);
			return standing(zone);
		}));
	}

	/** The state when a fetch can be asked for; otherwise what stands in the way. */
	private Mono<SyncState> stateToFetchIn() {
		return state().flatMap(state -> {
			if (!state.connected()) {
				return Mono.error(new NotNow("notConnected"));
			}
			if (state.stopped()) {
				return Mono.error(new NotNow("stopped"));
			}
			if (state.trouble() == Trouble.refused) {
				return Mono.error(new NotNow("refused"));
			}
			if (waits(state)) {
				return Mono.error(new NotNow("limited"));
			}
			return Mono.just(state);
		});
	}

	@Override
	public Mono<Void> startWhenDue() {
		return this.zones.zone()
			.flatMap(zone -> state()
				.filter(state -> state.connected() && !state.stopped() && state.trouble() != Trouble.refused
						&& !waits(state) && !this.run.running() && !this.run.rests())
				.flatMap(state -> due(state, this.clock.instant().atZone(zone))))
			.doOnNext(this.run::ask)
			.then();
	}

	private Mono<Wish> due(SyncState state, ZonedDateTime now) {
		LocalDate today = now.toLocalDate();
		Instant again = state.againAt();
		boolean morning = !now.toLocalTime().isBefore(SyncRun.MORNING)
				&& (state.morningOf() == null || state.morningOf().isBefore(today));
		if (morning || again != null && !now.toInstant().isBefore(again)) {
			return Mono.just(Wish.sync);
		}
		if (state.trouble() != null) {
			return Mono.empty();
		}
		return firstFetch(state, today).filter(FirstFetch::open)
			.map(open -> open.reachedDay() == null ? Wish.sync : Wish.earlierDays);
	}

}
