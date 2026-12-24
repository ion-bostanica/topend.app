package app.topend.api;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.utility.DockerImageName;

/**
 * A throwaway Percona Server for MongoDB 8.0 for adapter tests, the image production runs. Import it beside a
 * slice test; {@link #uri(GenericContainer)} reaches the same database from a fresh client.
 */
@TestConfiguration(proxyBeanMethods = false)
public class MongoContainerConfig {

	static final String IMAGE = "percona/percona-server-mongodb:8.0.40-17";

	static final int PORT = 27017;

	@Bean
	public GenericContainer<?> mongoContainer() {
		return new GenericContainer<>(DockerImageName.parse(IMAGE)).withExposedPorts(PORT)
			.withEnv("PERCONA_TELEMETRY_DISABLE", "1")
			.waitingFor(Wait.forLogMessage(".*Waiting for connections.*", 1));
	}

	@Bean
	DynamicPropertyRegistrar mongoUri(GenericContainer<?> mongoContainer) {
		return registry -> registry.add("spring.mongodb.uri", () -> uri(mongoContainer));
	}

	public static String uri(GenericContainer<?> mongo) {
		return "mongodb://" + mongo.getHost() + ":" + mongo.getMappedPort(PORT) + "/topend-test";
	}

}
