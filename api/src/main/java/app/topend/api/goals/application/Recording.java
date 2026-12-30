package app.topend.api.goals.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.function.BiFunction;
import java.util.function.Predicate;
import java.util.function.Supplier;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import app.topend.api.goals.application.port.in.NoZone;
import app.topend.api.goals.application.port.in.Saved;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.application.port.out.RecordStore;
import app.topend.api.goals.domain.Entry;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.EntryDraft.Arrival;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.Version;
import app.topend.api.goals.domain.Version.Action;
import app.topend.api.goals.domain.Version.Reason;
import app.topend.api.goals.domain.Version.Stamp;
import reactor.core.publisher.Mono;

/** How goals and habits save alike: each write appends one record, once per id of the device. */
class Recording {

	private final OwnerZone owner;

	private final OrderStore orders;

	private final Clock clock;

	Recording(OwnerZone owner, OrderStore orders, Clock clock) {
		this.owner = owner;
		this.orders = orders;
		this.clock = clock;
	}

	Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(NoZone::new));
	}

	LocalDate today(ZoneId zone) {
		return LocalDate.ofInstant(now(), zone);
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

	/** @param next makes the record from those saved for the goal or habit */
	<V extends Version> Mono<Saved> version(RecordStore<V> store, String id, String versionId, Action action,
			String author, BiFunction<List<V>, Stamp, V> next) {
		return zone().flatMap(zone -> {
			DeviceIds.check(id, "id");
			DeviceIds.check(versionId, "versionId");
			return once(store, versionId, there -> there.of().equals(id) && there.action() == action, "versionId",
					() -> store.of(id).collectList().map(saved -> {
						Instant now = now();
						return next.apply(saved, new Stamp(versionId, id, LocalDate.ofInstant(now, zone), author,
								SavedTimes.after(now, saved.stream().map(Version::savedAt))));
					}));
		}).map(repeated -> new Saved(id, versionId, repeated));
	}

	/** A new goal or habit takes no id that was used before, also not that of a removed one. */
	static void requireNew(List<? extends Version> saved) {
		if (!saved.isEmpty()) {
			throw new Refused("id");
		}
	}

	static <D> D required(D draft) {
		if (draft == null) {
			throw new Refused("version");
		}
		return draft;
	}

	static Reason reason(String name) {
		for (Reason reason : Reason.values()) {
			if (reason.name().equals(name)) {
				return reason;
			}
		}
		throw new Refused("reason");
	}

	static Mono<Void> unlessGone(Mono<Saved> removing) {
		return removing
			.onErrorResume(Refused.class,
					refused -> refused.code().equals(Refused.GONE) ? Mono.empty() : Mono.error(refused))
			.then();
	}

	/** @param next makes the record from those saved for the goal or habit */
	<E extends Entry> Mono<Boolean> entry(RecordStore<E> store, String of, EntryDraft draft, String author,
			BiFunction<List<E>, Arrival, Mono<E>> next) {
		return zone().flatMap(zone -> {
			DeviceIds.check(draft.id(), draft.after(), "id");
			return once(store, draft.id(), there -> draft.repeats(there, of), "id",
					() -> store.of(of).collectList().flatMap(saved -> {
						Instant now = now();
						return next.apply(saved, new Arrival(LocalDate.ofInstant(now, zone), now, author));
					}));
		});
	}

	/** Answers whether the record was there already; an id that another record has is refused. */
	private static <R> Mono<Boolean> once(RecordStore<R> store, String id, Predicate<R> same, String code,
			Supplier<Mono<R>> next) {
		Mono<Boolean> repeated = store.find(id).map(there -> {
			if (!same.test(there)) {
				throw new Refused(code);
			}
			return true;
		});
		return repeated.switchIfEmpty(Mono.defer(
				() -> next.get().flatMap(store::add).flatMap(added -> added ? Mono.just(false) : repeated)));
	}

	Mono<List<String>> order(String list) {
		return this.orders.find(list).map(ListOrder::ids).defaultIfEmpty(List.of());
	}

	<L extends Listed> Mono<Void> saveOrder(String list, List<String> ids, Mono<List<L>> all, String author) {
		return zone().then(all)
			.flatMap(listed -> this.orders.save(new ListOrder(list, Listed.order(ids, listed), author, now())));
	}

}
