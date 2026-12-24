package app.topend.api.data;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import app.topend.api.data.adapter.in.schedule.EraseRunner;
import app.topend.api.data.application.port.in.EraseUseCase;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

class EraseRunnerTest {

	@Test
	void looksForStoppedMovesAndDueDeletionsAtStart() throws InterruptedException {
		CountDownLatch asked = new CountDownLatch(1);
		EraseUseCase erases = Mockito.mock(EraseUseCase.class);
		BDDMockito.given(erases.goOn()).willReturn(Mono.fromRunnable(asked::countDown));

		try (AnnotationConfigApplicationContext app = new AnnotationConfigApplicationContext()) {
			app.registerBean(EraseUseCase.class, () -> erases);
			app.register(EraseRunner.class);
			app.refresh();

			assertThat(asked.await(10, TimeUnit.SECONDS)).isTrue();
		}
	}

}
