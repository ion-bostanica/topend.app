package app.topend.api.goals.application;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.goals.application.port.out.SourceEraseStore;
import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Source;
import app.topend.api.goals.domain.SourceErase;
import app.topend.api.goals.domain.StopReason;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Asks each source once for all that a screen needs of it, and no source that it does not need. */
@Component
public class Sources {

	private final List<ValueSource> sources;

	private final SourceEraseStore erases;

	public Sources(List<ValueSource> sources, SourceEraseStore erases) {
		this.sources = sources;
		this.erases = erases;
	}

	/** @param from the first day a goal or habit needs */
	record Need(Measured measured, LocalDate from) {
	}

	Mono<Readings> read(List<Need> needs, LocalDate today, ZoneId zone) {
		if (needs.stream().allMatch(need -> need.measured().measure().source() == Source.own)) {
			return Mono.just(Readings.NOTHING);
		}
		return this.erases.all()
			.collectList()
			.map(SourceErase::standing)
			.flatMap(erased -> Flux.fromIterable(this.sources)
				.flatMap(source -> read(source, needs, erased.get(source.source()), today, zone))
				.reduce(Readings.NOTHING, Readings::and));
	}

	/** After an erase the days since then are read too: a record there says that the source goes on. */
	private static Mono<Readings> read(ValueSource source, List<Need> needs, Instant erasedAt, LocalDate today,
			ZoneId zone) {
		List<Need> own = needs.stream()
			.filter(need -> need.measured().measure().source() == source.source())
			.toList();
		if (own.isEmpty()) {
			return Mono.empty();
		}
		Set<Measured> measured = own.stream().map(Need::measured).collect(Collectors.toSet());
		LocalDate from = Stream
			.concat(own.stream().map(Need::from),
					erasedAt == null ? Stream.of(today) : Stream.of(today, LocalDate.ofInstant(erasedAt, zone)))
			.min(Comparator.naturalOrder())
			.orElseThrow();
		return source.read(new ValueSource.Wanted(measured, from, today, zone))
			.map(found -> erasedAt != null && found.empty() ? found.readings().and(erased(measured)) : found.readings());
	}

	private static Readings erased(Set<Measured> measured) {
		return Readings.of(Map.of(),
				measured.stream().collect(Collectors.toMap(Function.identity(), each -> StopReason.erased)));
	}

}
