package app.topend.api.wearable;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentSkipListMap;

import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.WatchKey;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** The three stores of the module without a database. */
public class InMemoryWatch {

	public final ConcurrentSkipListMap<LocalDate, SavedDay> days = new ConcurrentSkipListMap<>();

	public final Map<String, SavedActivity> activities = new ConcurrentSkipListMap<>();

	private volatile SyncState state = SyncState.NEVER_CONNECTED;

	private volatile WatchKey key;

	public final WatchDayStore dayStore = new WatchDayStore() {

		@Override
		public Flux<SavedDay> between(LocalDate from, LocalDate to) {
			return Flux.defer(() -> Flux.fromIterable(from.isAfter(to) ? List.of()
					: List.copyOf(InMemoryWatch.this.days.subMap(from, true, to, true).values())));
		}

		@Override
		public Flux<LocalDate> dates(LocalDate from, LocalDate to) {
			return between(from, to).map(SavedDay::date);
		}

		@Override
		public Flux<LocalDate> incomplete() {
			return Flux.defer(() -> Flux.fromStream(
					InMemoryWatch.this.days.descendingMap().values().stream().filter(day -> !day.complete())))
				.map(SavedDay::date);
		}

		@Override
		public Flux<SavedDay> withoutBattery(LocalDate last) {
			return Flux.defer(() -> Flux.fromIterable(
					List.copyOf(InMemoryWatch.this.days.headMap(last, true).descendingMap().values())))
				.filter(day -> day.day().night() != null && !day.batteryAsked())
				.filter(day -> day.day().bodyBattery() == null || day.day().bodyBattery().atBedtime() == null
						|| day.day().bodyBattery().onWaking() == null);
		}

		@Override
		public Mono<Boolean> watchDataAfter(LocalDate date) {
			return Mono.fromSupplier(() -> InMemoryWatch.this.days.tailMap(date, false)
				.values()
				.stream()
				.anyMatch(SavedDay::watchData));
		}

		@Override
		public Mono<Boolean> anyNight() {
			return Mono.fromSupplier(
					() -> InMemoryWatch.this.days.values().stream().anyMatch(day -> day.day().night() != null));
		}

		@Override
		public Mono<Void> save(Collection<SavedDay> saved) {
			return Mono.fromRunnable(() -> saved.forEach(day -> InMemoryWatch.this.days.put(day.date(), day)));
		}

		@Override
		public Mono<Void> reopenSavedAfter(Instant instant) {
			return Mono.fromRunnable(() -> InMemoryWatch.this.days.replaceAll((date, day) -> day.savedAt()
				.isAfter(instant) ? new SavedDay(day.day(), day.watchData(), false,
						day.savedAt(), day.batteryAsked()) : day));
		}

	};

	public final ActivityStore activityStore = new ActivityStore() {

		@Override
		public Flux<SavedActivity> between(LocalDate from, LocalDate to) {
			return Flux.defer(() -> Flux.fromStream(InMemoryWatch.this.activities.values()
				.stream()
				.filter(each -> !each.activity().day().isBefore(from) && !each.activity().day().isAfter(to))
				.sorted(Comparator.comparing((SavedActivity each) -> each.activity().start()))));
		}

		@Override
		public Mono<Void> save(Collection<SavedActivity> saved) {
			return Mono.fromRunnable(
					() -> saved.forEach(each -> InMemoryWatch.this.activities.put(each.activity().id(), each)));
		}

		@Override
		public Flux<String> recordedKinds() {
			return Flux.defer(() -> Flux.fromStream(
					InMemoryWatch.this.activities.values().stream().map(each -> each.activity().kind()).distinct()));
		}

		@Override
		public Mono<Boolean> any() {
			return Mono.fromSupplier(() -> !InMemoryWatch.this.activities.isEmpty());
		}

		@Override
		public Mono<Void> removeOthers(LocalDate from, LocalDate to, Set<String> ids) {
			return Mono.fromRunnable(() -> InMemoryWatch.this.activities.values()
				.removeIf(each -> !each.activity().day().isBefore(from) && !each.activity().day().isAfter(to)
						&& !ids.contains(each.activity().id())));
		}

	};

	public final SyncStateStore stateStore = new SyncStateStore() {

		private Mono<Void> set(WatchKey key, LocalDate lastDay, LocalDate firstDay, StoppedBy stoppedBy) {
			InMemoryWatch.this.key = key;
			InMemoryWatch.this.state = new SyncState(key != null, lastDay, firstDay, stoppedBy, null, Set.of(), null,
					now().lastSyncAt(), now().morningOf());
			return Mono.empty();
		}

		private SyncState now() {
			return InMemoryWatch.this.state;
		}

		@Override
		public Mono<SyncState> state() {
			return Mono.fromSupplier(this::now);
		}

		@Override
		public Mono<WatchKey> key() {
			return Mono.fromSupplier(() -> InMemoryWatch.this.key);
		}

		@Override
		public Mono<Void> connect(WatchKey key, LocalDate lastDay, LocalDate firstDay) {
			return Mono.defer(() -> set(key, lastDay, firstDay, null));
		}

		@Override
		public Mono<Void> replaceKey(WatchKey key, LocalDate lastDay) {
			return Mono.defer(() -> set(key, lastDay, now().firstDay(), now().stoppedBy()));
		}

		@Override
		public Mono<Void> start(LocalDate firstDay) {
			return Mono.fromRunnable(() -> InMemoryWatch.this.state = new SyncState(now().connected(),
					now().lastDay(), firstDay, null, now().trouble(), now().missing(), now().againAt(),
					now().lastSyncAt(), now().morningOf()));
		}

		@Override
		public Mono<Void> deleteKey() {
			return Mono.defer(() -> set(null, null, now().firstDay(), now().stoppedBy()));
		}

		@Override
		public Mono<Void> stop(StoppedBy why, boolean deleteKey) {
			return Mono.defer(() -> set(deleteKey ? null : InMemoryWatch.this.key,
					deleteKey ? null : now().lastDay(), now().firstDay(), why));
		}

		@Override
		public Mono<Void> ended(SyncState.End end) {
			return Mono.fromRunnable(() -> InMemoryWatch.this.state = new SyncState(now().connected(),
					now().lastDay(), now().firstDay(), now().stoppedBy(), end.trouble(), end.missing(), end.againAt(),
					end.workedAt() == null ? now().lastSyncAt() : end.workedAt(),
					end.morningOf() == null ? now().morningOf() : end.morningOf()));
		}

	};

}
