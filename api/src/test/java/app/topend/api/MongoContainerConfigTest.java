package app.topend.api;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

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
		try (ServerSocket other = new ServerSocket(0, 50, InetAddress.getLoopbackAddress())) {
			Thread.ofVirtual().start(() -> answerAsAWebServer(other));
			WaitStrategyTarget container = mock(WaitStrategyTarget.class);
			given(container.getHost()).willReturn("localhost");
			given(container.getMappedPort(MongoContainerConfig.PORT)).willReturn(other.getLocalPort());

			assertThatExceptionOfType(ContainerLaunchException.class)
				.isThrownBy(() -> new MongoContainerConfig.DatabaseAnswers().waitUntilReady(container))
				.withMessageContaining("No database answers on")
				.withStackTraceContaining("reply message length 1347703880");
		}
	}

	@Test
	void aContainerThatDoesNotAnswerIsReplacedByANewOne() {
		try (GenericContainer<?> container = new MongoContainerConfig().mongoContainer()) {
			assertThat(container.getStartupAttempts()).isGreaterThan(1);
		}
	}

	/** Answers whatever it is sent, as the JDK's own web server does for some requests only. */
	private static void answerAsAWebServer(ServerSocket other) {
		while (!other.isClosed()) {
			try (Socket caller = other.accept()) {
				caller.getOutputStream()
					.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
				caller.getInputStream().readAllBytes();
			}
			catch (IOException e) {
				continue;
			}
		}
	}

}
