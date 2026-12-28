package app.topend.api.wearable.adapter.in.schedule;

import java.util.concurrent.TimeUnit;

import app.topend.api.wearable.application.port.in.SyncUseCase;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** At start and every minute: a sync that is due begins (R36, R114, R120). */
@Component
@EnableScheduling
public class SyncRunner {

	private final SyncUseCase sync;

	public SyncRunner(SyncUseCase sync) {
		this.sync = sync;
	}

	@Scheduled(fixedRate = 1, timeUnit = TimeUnit.MINUTES)
	public Mono<Void> look() {
		return this.sync.startWhenDue();
	}

}
