package app.topend.api.wearable;

import java.lang.reflect.Proxy;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import app.topend.api.wearable.adapter.in.schedule.SyncRunner;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

class SyncRunnerTest {

	@Test
	void looksForASyncThatIsDueAtStart() throws InterruptedException {
		CountDownLatch asked = new CountDownLatch(1);
		SyncUseCase sync = (SyncUseCase) Proxy.newProxyInstance(getClass().getClassLoader(),
				new Class<?>[] { SyncUseCase.class }, (proxy, method, arguments) -> switch (method.getName()) {
					case "startWhenDue" -> Mono.fromRunnable(asked::countDown);
					case "hashCode" -> System.identityHashCode(proxy);
					case "equals" -> proxy == arguments[0];
					case "toString" -> "sync";
					default -> throw new UnsupportedOperationException(method.getName());
				});

		try (AnnotationConfigApplicationContext app = new AnnotationConfigApplicationContext()) {
			app.registerBean(SyncUseCase.class, () -> sync);
			app.register(SyncRunner.class);
			app.refresh();

			assertThat(asked.await(10, TimeUnit.SECONDS)).isTrue();
		}
	}

}
