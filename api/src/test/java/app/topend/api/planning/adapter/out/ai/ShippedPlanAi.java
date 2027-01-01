package app.topend.api.planning.adapter.out.ai;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.function.Consumer;

import app.topend.api.planning.application.port.out.PlanAi;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.io.FileSystemResource;

/** The plan adapter of a provider with the settings of application.yaml, without the rest of the service. */
public final class ShippedPlanAi {

	private ShippedPlanAi() {
	}

	/** @param settings more settings as {@code name=value}, before the shipped ones */
	public static void with(String provider, Consumer<PlanAi> work, String... settings) {
		new ApplicationContextRunner().withInitializer(context -> shipped(context.getEnvironment()))
			.withUserConfiguration(AnthropicPlanAdapter.class, OpenAiPlanAdapter.class)
			.withPropertyValues("spring.ai.default=" + provider)
			.withPropertyValues(settings)
			.run(context -> work.accept(context.getBean(PlanAi.class)));
	}

	static void shipped(ConfigurableEnvironment environment) {
		try {
			new YamlPropertySourceLoader().load("shipped", new FileSystemResource("src/main/resources/application.yaml"))
				.forEach(environment.getPropertySources()::addLast);
		}
		catch (IOException unreadable) {
			throw new UncheckedIOException(unreadable);
		}
	}

}
