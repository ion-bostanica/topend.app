package app.topend.api.data.application;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.out.BackupEraser;
import app.topend.api.data.application.port.out.EraseLedger;
import app.topend.api.data.application.port.out.EraseLedger.Erase;
import app.topend.api.data.application.port.out.EraseLedger.State;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.data.application.port.out.ErasedRecords;
import app.topend.api.data.application.port.out.ErasedRecords.Saved;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Kind;
import app.topend.api.data.application.port.out.Records.Live;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * A request first saves what the owner wants as the erase's state; the moves then run one at a time
 * in the order they were asked for, so a stopped one goes on without the owner. Every move copies
 * before it deletes. The logs hold the part and the count, never record content (R9).
 */
@Service
public class EraseService implements EraseUseCase {

	public static final Duration TIME_TO_UNDO = Duration.ofDays(7);

	static final Duration PATIENCE = Duration.ofSeconds(20);

	private static final Logger log = LoggerFactory.getLogger(EraseService.class);

	private final List<Records> stores;

	private final List<EraseSteps> steps;

	private final EraseLedger ledger;

	private final ErasedRecords records;

	private final BackupEraser backups;

	private final Clock clock;

	private final Duration patience;

	private final MoveQueue queue = new MoveQueue();

	@Autowired
	public EraseService(List<Records> stores, List<EraseSteps> steps, EraseLedger ledger, ErasedRecords records,
			BackupEraser backups) {
		this(stores, steps, ledger, records, backups, Clock.systemUTC(), PATIENCE);
	}

	/** @param patience how long a request waits for its move before it answers that the move goes on */
	public EraseService(List<Records> stores, List<EraseSteps> steps, EraseLedger ledger, ErasedRecords records,
			BackupEraser backups, Clock clock, Duration patience) {
		this.stores = stores;
		this.steps = steps;
		this.ledger = ledger;
		this.records = records;
		this.backups = backups;
		this.clock = clock;
		this.patience = patience;
	}

	@Override
	public Mono<Erased> erase(Part part, String author) {
		return toItsEnd(steps(part).concatMap(step -> step.beforeErase(part)).then(Mono.defer(() -> {
			Instant now = now();
			Erase erase = new Erase(UUID.randomUUID().toString(), part, now, now.plus(TIME_TO_UNDO), State.erasing,
					now, author);
			return this.ledger.save(erase)
				.then(Mono.defer(() -> progress(erase, moves(), State.waiting)))
				.flatMap(progress -> counts(erase).map(counts -> new Erased(erase, counts, progress)));
		})));
	}

	@Override
	public Flux<Open> open() {
		return this.ledger.open()
			.sort(Comparator.comparing(Erase::erasedAt))
			.concatMap(erase -> added(erase.part()).map(added -> new Open(erase.id(), erase.part(), erase.erasedAt(),
					erase.deleteAt(), erase.state(), added)));
	}

	private Mono<Live> added(Part part) {
		return Flux.fromIterable(this.stores)
			.filter(store -> part.covers(store.part()))
			.concatMap(Records::live)
			.reduce(Live.NOTHING, (one, other) -> {
				List<String> plans = new ArrayList<>(one.plans());
				plans.addAll(other.plans());
				return new Live(List.copyOf(plans), one.bodyData() || other.bodyData(), one.meals() + other.meals(),
						one.days() + other.days());
			});
	}

	@Override
	public Mono<Progress> undo(String id) {
		return toItsEnd(this.ledger.change(id, Set.of(State.erasing, State.waiting), State.undoing, now())
			.then(Mono.defer(() -> known(id)))
			.flatMap(erase -> switch (erase.state()) {
				case undone -> Mono.just(Progress.done);
				case undoing -> progress(erase, moves(), State.undone);
				case deleted -> Mono.error(new AlreadyDeleted());
				case deleting, erasing, waiting -> Mono.error(new GoesTheOtherWay(erase.state()));
			}));
	}

	@Override
	public Mono<Progress> deleteNow(String id) {
		return toItsEnd(known(id)
			.flatMap(erase -> erase.state() != State.erasing ? Mono.just(erase)
					: progress(erase, moves(), State.waiting).then(Mono.defer(() -> known(id))))
			.flatMap(erase -> erase.state() != State.waiting ? Mono.just(erase)
					: backupsCanBeReplaced()
						.then(Mono.defer(() -> this.ledger.change(id, Set.of(State.waiting), State.deleting, now())))
						.then(Mono.defer(() -> known(id))))
			.flatMap(erase -> switch (erase.state()) {
				case deleted -> Mono.just(Progress.done);
				case deleting -> progress(erase, deletion(id), State.deleted);
				case erasing -> Mono.error(new StillErasing());
				case waiting, undoing, undone -> Mono.error(new GoesTheOtherWay(erase.state()));
			}));
	}

	@Override
	public Mono<Void> goOn() {
		return this.queue.run(moves())
			.onErrorResume(stopped -> Mono.empty())
			.thenMany(Flux.defer(this.ledger::open))
			.filter(this::toBeDeleted)
			.concatMap(erase -> this.queue.run(deletion(erase.id())).onErrorResume(stopped -> Mono.empty()))
			.then()
			.onErrorResume(unreadable -> {
				log.warn("The waiting erases could not be read ({})", unreadable.getClass().getSimpleName());
				return Mono.empty();
			});
	}

	private Mono<Erase> known(String id) {
		return this.ledger.find(id).switchIfEmpty(Mono.error(UnknownErase::new));
	}

	private Mono<Progress> progress(Erase erase, Mono<Void> move, State end) {
		return this.queue.run(move)
			.then(Mono.defer(() -> this.ledger.find(erase.id())))
			.map(moved -> moved.state() == end ? Progress.done : Progress.goesOnByItself)
			.timeout(this.patience, Mono.just(Progress.goesOnByItself))
			.onErrorReturn(Progress.goesOnByItself);
	}

	/** Every erase and undo asked for, oldest first; one that stops holds back the later ones. */
	private Mono<Void> moves() {
		return Mono.defer(() -> this.ledger.open()
			.filter(erase -> erase.state() == State.erasing || erase.state() == State.undoing)
			.sort(Comparator.comparing(Erase::since))
			.next()
			.flatMap(erase -> (erase.state() == State.erasing ? setAside(erase) : bringBack(erase))
				.doOnError(failed -> stopped(erase, failed))
				.then(moves())));
	}

	private Mono<Void> setAside(Erase erase) {
		return Flux.fromIterable(kinds(erase.part()))
			.concatMap(kind -> setAside(erase, kind))
			.then(Mono.defer(() -> total(erase)))
			.flatMap(count -> this.ledger.change(erase.id(), Set.of(State.erasing), State.waiting, now())
				.doOnNext(changed -> log.info("Erased part={} records={}", erase.part(), count)))
			.then();
	}

	private Mono<Void> setAside(Erase erase, Kind kind) {
		return this.records.savedUpTo(erase.erasedAt(), kind)
			.concatMap(saved -> setAside(erase, kind, saved).thenReturn(saved.id()), 1)
			.count()
			.flatMap(found -> found == 0 ? Mono.empty() : setAside(erase, kind));
	}

	private Mono<Void> setAside(Erase erase, Kind kind, Saved saved) {
		return this.records.copyAside(erase.id(), kind, saved)
			.then(Mono.defer(() -> this.records.removeLive(kind, saved)))
			.flatMap(removed -> removed ? Mono.empty() : this.records.dropCopy(erase.id(), kind, saved));
	}

	private Mono<Void> bringBack(Erase erase) {
		return total(erase).flatMap(count -> Flux.fromIterable(kinds(erase.part()))
			.concatMap(kind -> this.records.aside(erase.id(), kind)
				.concatMap(saved -> this.records.bringBack(kind, saved)
					.then(Mono.defer(() -> this.records.dropCopy(erase.id(), kind, saved))), 1))
			.thenMany(steps(erase.part()).concatMap(step -> step.afterUndo(erase.erasedAt())))
			.then(Mono.defer(() -> this.ledger.change(erase.id(), Set.of(State.undoing), State.undone, now())))
			.doOnNext(changed -> log.info("Undone part={} records={}", erase.part(), count))
			.then());
	}

	private boolean toBeDeleted(Erase erase) {
		return erase.state() == State.deleting
				|| erase.state() == State.waiting && !erase.deleteAt().isAfter(this.clock.instant());
	}

	private Mono<Void> deletion(String id) {
		return Mono.defer(() -> this.ledger.find(id)
			.filter(this::toBeDeleted)
			.flatMap(erase -> backupsCanBeReplaced()
				.then(Mono.defer(() -> this.ledger.change(id, Set.of(State.waiting, State.deleting), State.deleting,
						now())))
				.flatMap(deleting -> deleting ? deleteForGood(erase) : Mono.empty())
				.doOnError(failed -> stopped(erase, failed))));
	}

	private Mono<Void> deleteForGood(Erase erase) {
		return total(erase).flatMap(count -> Flux.fromIterable(kinds(erase.part()))
			.concatMap(kind -> this.records.deleteAside(erase.id(), kind))
			.then(Mono.defer(this.backups::replaceBackups))
			.then(Mono.defer(() -> this.ledger.change(erase.id(), Set.of(State.deleting), State.deleted, now())))
			.doOnNext(changed -> log.info("Deleted for good part={} records={}", erase.part(), count))
			.then());
	}

	private Mono<Void> backupsCanBeReplaced() {
		return this.backups.check().onErrorMap(BackupsNotReplaced::new);
	}

	private static void stopped(Erase erase, Throwable failed) {
		log.warn("Stopped part={} state={} ({}); it is tried again", erase.part(), erase.state(),
				failed.getClass().getSimpleName());
	}

	private Mono<Long> total(Erase erase) {
		return Flux.fromIterable(kinds(erase.part()))
			.concatMap(kind -> this.records.countAside(erase.id(), kind))
			.reduce(0L, Long::sum);
	}

	private Mono<Map<String, Long>> counts(Erase erase) {
		return Flux.fromIterable(kinds(erase.part()))
			.concatMap(kind -> this.records.countAside(erase.id(), kind).map(count -> Map.entry(kind.name(), count)))
			.collect(LinkedHashMap<String, Long>::new, (counts, count) -> counts.put(count.getKey(), count.getValue()))
			.<Map<String, Long>>map(counts -> counts)
			.onErrorReturn(Map.of());
	}

	private Flux<EraseSteps> steps(Part part) {
		return Flux.fromIterable(this.steps).filter(step -> part.covers(step.part()));
	}

	private List<Kind> kinds(Part part) {
		return this.stores.stream()
			.filter(store -> part.covers(store.part()))
			.flatMap(store -> store.kinds().stream())
			.toList();
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

	/** A closed browser cancels the request: what it asked for must still run to its end. */
	private static <T> Mono<T> toItsEnd(Mono<T> work) {
		return Mono.fromFuture(work::toFuture, true);
	}

}
