package app.topend.api.planning.application.port.out;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.planning.domain.WatchedDay;
import reactor.core.publisher.Mono;

/** The recorded nights and activities. */
public interface WatchSource {

	/** Each day between, both included, oldest first; also a day the watch gave nothing for. */
	Mono<List<WatchedDay>> days(LocalDate from, LocalDate to, ZoneId zone);

}
