package app.topend.api.dependency.application;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.function.BiFunction;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import app.topend.api.dependency.application.port.in.DependencyUseCase;
import app.topend.api.dependency.application.port.in.NoZone;
import app.topend.api.dependency.application.port.out.OwnerZone;
import app.topend.api.dependency.application.port.out.RecordStore;
import app.topend.api.dependency.domain.Periods;
import app.topend.api.dependency.domain.Runs;
import app.topend.api.dependency.domain.Track;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.TrackVersion.Action;
import app.topend.api.dependency.domain.TrackVersion.Kind;
import app.topend.api.dependency.domain.TrackVersion.Stamp;
import app.topend.api.dependency.domain.Use;
import app.topend.api.dependency.domain.UseDraft;
import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record. Nothing here logs: a name, a unit or an amount is private (R149). */
@Service
public class DependencyService implements DependencyUseCase {

	private final RecordStore<TrackVersion> versions;

	private final RecordStore<Use> uses;

	private final OwnerZone owner;

	private final Clock clock;

	@Autowired
	public DependencyService(RecordStore<TrackVersion> versions, RecordStore<Use> uses, OwnerZone owner) {
		this(versions, uses, owner, Clock.systemUTC());
	}

	public DependencyService(RecordStore<TrackVersion> versions, RecordStore<Use> uses, OwnerZone owner, Clock clock) {
		this.versions = versions;
		this.uses = uses;
		this.owner = owner;
		this.clock = clock;
	}

	@Override
	public Mono<Tracks> tracks() {
		return zone().flatMap(zone -> Mono.zip(all(), this.uses.all().collectList()).map(saved -> {
			Instant now = now();
			Map<String, List<Use>> ofTrack = saved.getT2().stream().collect(Collectors.groupingBy(Use::trackId));
			return new Tracks(LocalDate.ofInstant(now, zone), zone.getId(),
					saved.getT1()
						.stream()
						.map(track -> counted(track, Use.standing(ofTrack.getOrDefault(track.id(), List.of())), now, zone))
						.toList());
		}));
	}

	private static Counted counted(Track track, List<Use> standing, Instant now, ZoneId zone) {
		return track.kind() == Kind.stop ? new Counted(track, Runs.of(track, standing, now, zone), null)
				: new Counted(track, null, Periods.of(track, standing, now, zone));
	}

	@Override
	public Mono<List<Use>> uses(String trackId) {
		return zone().then(this.versions.ofTrack(trackId).collectList()).flatMap(saved -> {
			if (Track.all(saved).isEmpty()) {
				return Mono.error(new Unknown());
			}
			return this.uses.ofTrack(trackId).collectList().map(Use::standing);
		});
	}

	@Override
	public Mono<List<Place>> places() {
		return zone().then(all()).map(tracks -> {
			List<Track> active = tracks.stream().filter(Track::active).toList();
			return IntStream.range(0, active.size())
				.mapToObj(i -> new Place(active.get(i).id(), i + 1, active.get(i).takesAmount()))
				.toList();
		});
	}

	private Mono<List<Track>> all() {
		return this.versions.all().collectList().map(Track::all);
	}

	@Override
	public Mono<Saved> create(String trackId, String versionId, TrackDraft draft, String author) {
		return version(trackId, versionId, Action.version, author, (saved, stamp) -> {
			if (!saved.isEmpty()) {
				throw new Refused("id");
			}
			return Track.first(required(draft), stamp);
		});
	}

	@Override
	public Mono<Saved> change(String trackId, String versionId, TrackDraft draft, String author) {
		return version(trackId, versionId, Action.version, author,
				(saved, stamp) -> Track.live(saved).change(required(draft), stamp));
	}

	@Override
	public Mono<Saved> end(String trackId, String versionId, String author) {
		return version(trackId, versionId, Action.end, author, (saved, stamp) -> Track.live(saved).ending(stamp));
	}

	@Override
	public Mono<Saved> resume(String trackId, String versionId, String author) {
		return version(trackId, versionId, Action.resume, author, (saved, stamp) -> Track.live(saved).resuming(stamp));
	}

	@Override
	public Mono<Void> remove(String trackId, String versionId, String author) {
		return version(trackId, versionId, Action.removal, author, (saved, stamp) -> Track.live(saved).removal(stamp))
			.onErrorResume(Refused.class,
					refused -> refused.code().equals(Refused.GONE) ? Mono.empty() : Mono.error(refused))
			.then();
	}

	private static TrackDraft required(TrackDraft draft) {
		if (draft == null) {
			throw new Refused("version");
		}
		return draft;
	}

	/** @param next makes the record from those saved for the track */
	private Mono<Saved> version(String trackId, String versionId, Action action, String author,
			BiFunction<List<TrackVersion>, Stamp, TrackVersion> next) {
		return zone().flatMap(zone -> {
			DeviceIds.check(trackId, "id");
			DeviceIds.check(versionId, "versionId");
			return once(this.versions, versionId,
					there -> there.trackId().equals(trackId) && there.action() == action, "versionId",
					() -> this.versions.ofTrack(trackId)
						.collectList()
						.map(saved -> next.apply(saved, new Stamp(versionId, trackId, author,
								SavedTimes.after(now(), saved.stream().map(TrackVersion::savedAt))))));
		}).map(repeated -> new Saved(trackId, versionId, repeated));
	}

	@Override
	public Mono<Boolean> use(String trackId, UseDraft draft, String author) {
		return zone().flatMap(zone -> {
			DeviceIds.check(draft.id(), draft.after(), "id");
			return once(this.uses, draft.id(), there -> draft.repeats(there, trackId), "id",
					() -> Mono.zip(this.versions.ofTrack(trackId).collectList(), this.uses.ofTrack(trackId).collectList())
						.map(saved -> draft.use(Track.live(saved.getT1()), saved.getT2(), now(), author)));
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

	private Mono<ZoneId> zone() {
		return this.owner.zone().switchIfEmpty(Mono.error(NoZone::new));
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

}
