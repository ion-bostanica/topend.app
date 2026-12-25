package app.topend.api.care.application.port.out;

import java.time.LocalDate;

import app.topend.api.care.domain.Mark;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Every mark ever made; none is ever changed (ADR 0017). */
public interface MarkStore {

	/** Appends a mark; false, and nothing is saved, when its id is taken. */
	Mono<Boolean> add(Mark mark);

	Mono<Mark> find(String id);

	/** The marks of these days, both included. */
	Flux<Mark> between(LocalDate from, LocalDate to);

}
