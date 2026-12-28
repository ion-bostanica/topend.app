package app.topend.api.wearable.application;

import java.time.Instant;
import java.time.LocalDate;

import app.topend.api.wearable.application.SyncGate.Pass;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.WatchKey;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Connects, stops and starts the sync. */
@Service
public class SyncControl {

	private final SyncStateStore state;

	private final WatchDayStore days;

	private final SyncGate gate;

	public SyncControl(SyncStateStore state, WatchDayStore days, SyncGate gate) {
		this.state = state;
		this.days = days;
		this.gate = gate;
	}

	public Mono<SyncState> state() {
		return this.state.state();
	}

	/** Saves an accepted key with the first day, which also starts a stopped sync. */
	public Mono<Void> connect(WatchKey key, LocalDate lastDay, LocalDate firstDay) {
		return this.gate.close(this.state.connect(key, lastDay, firstDay));
	}

	/** Saves another accepted key; a stopped sync stays stopped (R122). */
	public Mono<Void> replaceKey(WatchKey key, LocalDate lastDay) {
		return this.gate.close(this.state.replaceKey(key, lastDay));
	}

	public Mono<Void> start(LocalDate firstDay) {
		return this.gate.change(this.state.start(firstDay));
	}

	/** What is saved stays (R111). */
	public Mono<Void> removeKey() {
		return this.gate.close(this.state.deleteKey());
	}

	/** Answers false, and saves nothing, when the sync was stopped or its key changed since. */
	public Mono<Boolean> ended(Pass pass, SyncState.End end) {
		return this.gate.write(pass, this.state.ended(end));
	}

	/** Stops the sync before an erase, and deletes the key when everything is erased (R121, R127). */
	public Mono<Void> stopForErase(boolean everything) {
		return this.gate.close(this.state.stop(StoppedBy.erase, everything));
	}

	/** After an undo the days fetched since the erase are compared with the watch again (R122). */
	public Mono<Void> compareAgain(Instant erasedAt) {
		return this.gate.change(this.days.reopenSavedAfter(erasedAt));
	}

}
