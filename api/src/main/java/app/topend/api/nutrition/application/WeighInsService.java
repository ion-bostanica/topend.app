package app.topend.api.nutrition.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.weight.WeighIn;
import app.topend.api.nutrition.domain.weight.WeighInDraft;
import app.topend.api.nutrition.domain.weight.WeighIns;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; what counts is worked out on read by {@link WeighIns}. */
@Service
public class WeighInsService implements WeighInsUseCase {

	private final WeighInStore store;

	private final ProfileStore profiles;

	private final Clock clock;

	@Autowired
	public WeighInsService(WeighInStore store, ProfileStore profiles) {
		this(store, profiles, Clock.systemUTC());
	}

	public WeighInsService(WeighInStore store, ProfileStore profiles, Clock clock) {
		this.store = store;
		this.profiles = profiles;
		this.clock = clock;
	}

	@Override
	public Mono<List<WeighIns.Weighed>> weighIns() {
		return read().map(read -> read.saved().newestFirst());
	}

	@Override
	public Mono<Saved> save(WeighInDraft draft, String author) {
		return read().flatMap(read -> {
			DeviceIds.check(draft.id(), draft.after(), "id");
			Optional<WeighIn> there = read.saved().find(draft.id());
			if (there.isPresent()) {
				return Mono.just(repeated(there.get(), draft, read));
			}
			WeighIn next = draft.weighIn(read.saved(), read.today(), read.now(), author);
			WeighIns after = withoutLosingTheLast(read.saved(), next);
			return this.store.add(next)
				.flatMap(added -> added
						? Mono.just(new Saved(false, after.changedSince(read.saved(), read.today())))
						: read().map(again -> repeated(again.saved().find(draft.id()).orElseThrow(), draft, again)));
		});
	}

	/** The answer to the first call may never have arrived, so this one says the same. */
	private static Saved repeated(WeighIn there, WeighInDraft draft, Read read) {
		if (!draft.repeats(there, read.saved())) {
			throw new Refused("id");
		}
		WeighIns before = read.saved().before(there);
		return new Saved(true, before.with(there).changedSince(before, read.today()));
	}

	@Override
	public Mono<Void> remove(LocalDate date, String id, String author) {
		return read().flatMap(read -> {
			DeviceIds.check(id, "id");
			Optional<WeighIn> there = read.saved().find(id);
			if (there.isPresent()) {
				if (!there.get().removed() || !there.get().date().equals(date)) {
					throw new Refused("id");
				}
				return Mono.empty();
			}
			if (!read.saved().stands(date)) {
				return Mono.empty();
			}
			WeighIn removal = read.saved().removal(id, date, read.now(), author);
			withoutLosingTheLast(read.saved(), removal);
			return this.store.add(removal).then();
		});
	}

	private static WeighIns withoutLosingTheLast(WeighIns saved, WeighIn next) {
		WeighIns after = saved.with(next);
		if (after.isEmpty()) {
			throw new Refused("only");
		}
		return after;
	}

	private Mono<Read> read() {
		return Mono.zip(this.store.all().collectList(), this.profiles.history().collectList()).map(all -> {
			if (all.getT2().isEmpty()) {
				throw new TargetsUseCase.NoProfile();
			}
			Instant now = this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
			ZoneId zone = all.getT2().getLast().zoneId();
			return new Read(new WeighIns(all.getT1(), all.getT2()), LocalDate.ofInstant(now, zone), now);
		});
	}

	private record Read(WeighIns saved, LocalDate today, Instant now) {
	}

}
