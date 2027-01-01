package app.topend.api;

import java.time.Duration;
import java.util.concurrent.TimeUnit;

import com.mongodb.ConnectionString;
import com.mongodb.MongoClientSettings;
import com.mongodb.reactivestreams.client.MongoClient;
import com.mongodb.reactivestreams.client.MongoClients;
import org.bson.Document;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.containers.ContainerLaunchException;
import org.testcontainers.containers.ContainerState;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.AbstractWaitStrategy;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.containers.wait.strategy.WaitAllStrategy;
import org.testcontainers.utility.DockerImageName;
import reactor.core.publisher.Mono;

/**
 * A throwaway Percona Server for MongoDB 8.0 for adapter tests, the image production runs. Import it beside a
 * slice test; {@link #uri(ContainerState)} reaches the same database from a fresh client. A container whose port
 * is answered by another program of this machine is given up for a new one, on a new port.
 */
@TestConfiguration(proxyBeanMethods = false)
public class MongoContainerConfig {

	static final String IMAGE = "percona/percona-server-mongodb:8.0.40-17";

	static final int PORT = 27017;

	@Bean
	public GenericContainer<?> mongoContainer() {
		return new GenericContainer<>(DockerImageName.parse(IMAGE)).withExposedPorts(PORT)
			.withEnv("PERCONA_TELEMETRY_DISABLE", "1")
			.waitingFor(new WaitAllStrategy().withStrategy(Wait.forLogMessage(".*Waiting for connections.*", 1))
				.withStrategy(new DatabaseAnswers()))
			.withStartupAttempts(3);
	}

	@Bean
	DynamicPropertyRegistrar mongoUri(GenericContainer<?> mongoContainer) {
		return registry -> registry.add("spring.mongodb.uri", () -> uri(mongoContainer));
	}

	public static String uri(ContainerState mongo) {
		return "mongodb://" + mongo.getHost() + ":" + mongo.getMappedPort(PORT) + "/topend-test";
	}

	/** Ready once the database itself answers on the published port, not only in the container's log. */
	static class DatabaseAnswers extends AbstractWaitStrategy {

		static final Duration LIMIT = Duration.ofSeconds(10);

		@Override
		protected void waitUntilReady() {
			String uri = uri(waitStrategyTarget);
			MongoClientSettings settings = MongoClientSettings.builder()
				.applyConnectionString(new ConnectionString(uri))
				.applyToClusterSettings(
						cluster -> cluster.serverSelectionTimeout(LIMIT.toMillis(), TimeUnit.MILLISECONDS))
				.build();
			try (MongoClient client = MongoClients.create(settings)) {
				Mono.from(client.getDatabase("admin").runCommand(new Document("ping", 1))).block(LIMIT.plusSeconds(5));
			}
			catch (RuntimeException e) {
				throw new ContainerLaunchException("No database answers on " + uri, e);
			}
		}

	}

}
