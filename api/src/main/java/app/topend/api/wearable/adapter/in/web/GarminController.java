package app.topend.api.wearable.adapter.in.web;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.application.port.in.SyncUseCase.Standing;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/** The Garmin block of Settings. No answer holds the key or a part of it (R111). */
@RestController
public class GarminController {

	private final SyncUseCase sync;

	public GarminController(SyncUseCase sync) {
		this.sync = sync;
	}

	@GetMapping("/wearable/garmin")
	public Mono<GarminAnswer> state() {
		return this.sync.standing().map(GarminAnswer::of);
	}

	@PostMapping(value = "/wearable/garmin/key", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<GarminAnswer> enterKey(@RequestBody NewKey entered) {
		return this.sync.enterKey(new WatchKey(entered.key()), day(entered.lastDay()), day(entered.firstDay()))
			.map(GarminAnswer::of);
	}

	@DeleteMapping("/wearable/garmin/key")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> removeKey() {
		return this.sync.removeKey();
	}

	@PostMapping(value = "/wearable/garmin/first-day", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<GarminAnswer> goBackTo(@RequestBody FirstDay entered) {
		return this.sync.goBackTo(day(entered.firstDay())).map(GarminAnswer::of);
	}

	@PostMapping("/wearable/garmin/sync")
	@ResponseStatus(HttpStatus.ACCEPTED)
	public Mono<GarminAnswer> syncNow() {
		return this.sync.syncNow().map(GarminAnswer::of);
	}

	/** What is no date becomes one out of every range, so that it is refused by its field's name. */
	private static LocalDate day(String entered) {
		try {
			return entered == null ? null : LocalDate.parse(entered);
		}
		catch (DateTimeException ex) {
			return LocalDate.MIN;
		}
	}

	record NewKey(String key, String lastDay, String firstDay) {

		/** The framework writes a request's body to its debug log. */
		@Override
		public String toString() {
			return "[key]";
		}

	}

	record FirstDay(String firstDay) {
	}

	record GarminAnswer(LocalDate today, String zone, boolean connected, LocalDate lastDay, LocalDate firstDay,
			LocalDate reachedDay, Instant lastSyncAt, SyncState.StoppedBy stoppedBy, SyncState.Trouble trouble,
			List<WatchKind> missing, Instant againAt, boolean running, List<LocalDate> fetching,
			boolean hasRecords) {

		static GarminAnswer of(Standing standing) {
			SyncState sync = standing.sync();
			return new GarminAnswer(standing.today(), standing.zone().getId(), sync.connected(), sync.lastDay(),
					sync.firstDay(), standing.reachedDay(), sync.lastSyncAt(), sync.stoppedBy(), sync.trouble(),
					sync.missing().stream().sorted().toList(), sync.againAt(), standing.running(),
					standing.fetching(), standing.hasRecords());
		}

	}

}
