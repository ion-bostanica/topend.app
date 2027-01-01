package app.topend.api.planning.application;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

import app.topend.api.planning.application.port.out.RequestStore;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * The life of a request after it was asked. One that nobody writes any more, because the service
 * restarted or its time is over, is ended by whoever looks next, so none can stand in the way (R167).
 */
@Component
public class PlanRequests {

	private final RequestStore store;

	private final PlanningGate gate;

	private final Clock clock;

	private final Instant started;

	@Autowired
	public PlanRequests(RequestStore store, PlanningGate gate) {
		this(store, gate, Clock.systemUTC());
	}

	/** A request from before this was made belongs to an earlier start of the service. */
	public PlanRequests(RequestStore store, PlanningGate gate, Clock clock) {
		this.store = store;
		this.gate = gate;
		this.clock = clock;
		this.started = now();
	}

	/** Every request as it stands, in the order asked, also when an end cannot be saved. */
	public Mono<List<PlanRequest>> all() {
		return this.store.all().collectList().flatMap(saved -> {
			List<PlanRequest> present = saved.stream().map(this::present).toList();
			return present.equals(saved) ? Mono.just(saved) : this.gate.write(settled()).onErrorReturn(present);
		});
	}

	/** An erase of plans ends what is being written; its late answer finds no running request (R185). */
	public Mono<Void> endForErase() {
		return this.gate.write(settled().flatMapMany(Flux::fromIterable)
			.filter(PlanRequest::running)
			.concatMap(request -> end(request, End.erased, null, null, null))
			.then());
	}

	/** As {@link #all}, but every end is saved or this fails; for a caller that holds the gate. */
	Mono<List<PlanRequest>> settled() {
		return this.store.all().collectList().flatMapMany(Flux::fromIterable).concatMap(saved -> {
			PlanRequest present = present(saved);
			return present.equals(saved) ? Mono.just(saved) : this.store.save(present).thenReturn(present);
		}).collectList();
	}

	/** The request while it may still save something, else empty; for a caller that holds the gate. */
	Mono<PlanRequest> running(String id) {
		return this.store.all()
			.filter(request -> request.id().equals(id))
			.next()
			.map(this::present)
			.filter(PlanRequest::running);
	}

	Mono<Void> add(PlanRequest request) {
		return this.store.save(request);
	}

	Mono<Void> end(PlanRequest request, End end, String ruleId, String planId, Made made) {
		return this.store.save(request.ended(end, ruleId, planId, made, now()));
	}

	private PlanRequest present(PlanRequest saved) {
		if (!saved.running()) {
			return saved;
		}
		if (saved.askedAt().isBefore(this.started)) {
			return saved.ended(End.restart, null, null, null, now());
		}
		return saved.overdue(now()) ? saved.ended(End.slow, null, null, null, now()) : saved;
	}

	/** MongoDB keeps milliseconds. */
	private Instant now() {
		return this.clock.instant().truncatedTo(ChronoUnit.MILLIS);
	}

}
