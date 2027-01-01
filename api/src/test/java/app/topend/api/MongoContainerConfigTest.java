package app.topend.api;

import java.net.InetAddress;
import java.net.InetSocketAddress;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.ContainerLaunchException;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.WaitStrategyTarget;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;

/** The test database is only used when the database, and no other program, answers on its port. */
class MongoContainerConfigTest {

	@Test
	void aPortAnsweredByAWebServerIsNotTheDatabase() throws Exception {
		HttpServer other = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		other.start();
		try {
			WaitStrategyTarget container = mock(WaitStrategyTarget.class);
			given(container.getHost()).willReturn("localhost");
			given(container.getMappedPort(MongoContainerConfig.PORT)).willReturn(other.getAddress().getPort());

			assertThatExceptionOfType(ContainerLaunchException.class)
				.isThrownBy(() -> new MongoContainerConfig.DatabaseAnswers().waitUntilReady(container))
				.withMessageContaining("No database answers on")
				.withStackTraceContaining("reply message length 1347703880");
		}
		finally {
			other.stop(0);
		}
	}

	@Test
	void aContainerThatDoesNotAnswerIsReplacedByANewOne() {
		try (GenericContainer<?> container = new MongoContainerConfig().mongoContainer()) {
			assertThat(container.getStartupAttempts()).isGreaterThan(1);
		}
	}

}
