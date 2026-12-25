package app.topend.api.data.adapter.in.schedule;

import java.util.concurrent.TimeUnit;

import app.topend.api.data.application.port.in.EraseUseCase;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** At start and every minute: a stopped move goes on, a due deletion runs (R105). */
@Component
@EnableScheduling
public class EraseRunner {

	private final EraseUseCase erases;

	public EraseRunner(EraseUseCase erases) {
		this.erases = erases;
	}

	@Scheduled(fixedRate = 1, timeUnit = TimeUnit.MINUTES)
	public Mono<Void> goOn() {
		return this.erases.goOn();
	}

}
