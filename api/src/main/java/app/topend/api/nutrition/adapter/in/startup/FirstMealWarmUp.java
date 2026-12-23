package app.topend.api.nutrition.adapter.in.startup;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Duration;

import javax.imageio.ImageIO;

import app.topend.api.nutrition.adapter.out.mongo.PhotoReducer;
import app.topend.api.nutrition.application.ConsumptionService;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;

/**
 * Runs one extraction and one photo reduction in the background once the application is ready, so
 * the owner's first meal after a restart does not pay for class loading, compiling and the first
 * connections. It calls the ports directly: nothing is stored and no owner data is used. The logs
 * name only the type of a failure, never its message, which could hold a key.
 */
@Component
@ConditionalOnProperty(name = "topend.warm-up", havingValue = "true")
public class FirstMealWarmUp {

	static final String MEAL = "one apple";

	private static final Logger log = LoggerFactory.getLogger(FirstMealWarmUp.class);

	private final VisionExtractionPort extraction;

	private final Environment environment;

	FirstMealWarmUp(VisionExtractionPort extraction, Environment environment) {
		this.extraction = extraction;
		this.environment = environment;
	}

	@EventListener(ApplicationReadyEvent.class)
	void start() {
		String key = this.environment.getProperty("spring.ai." + this.extraction.provider() + ".api-key");
		if (!StringUtils.hasText(key)) {
			log.info("Warm-up: skipped, the provider in use has no key");
			return;
		}
		step("extraction", Mono.defer(() -> this.extraction.extractFromText(MEAL)).timeout(ConsumptionService.CEILING))
			.then(step("photo", Mono.fromCallable(() -> PhotoReducer.reduce(photo()))))
			.subscribeOn(Schedulers.boundedElastic())
			.subscribe();
	}

	private static Mono<Void> step(String name, Mono<?> work) {
		return Mono.defer(() -> {
			long start = System.nanoTime();
			return work.then()
				.doOnSuccess(done -> log.info("Warm-up: {} ready in {} ms", name,
						Duration.ofNanos(System.nanoTime() - start).toMillis()))
				.onErrorResume(failed -> {
					log.warn("Warm-up: {} failed ({})", name, failed.getClass().getSimpleName());
					return Mono.empty();
				});
		});
	}

	private static byte[] photo() throws IOException {
		BufferedImage image = new BufferedImage(PhotoReducer.LONG_EDGE, PhotoReducer.LONG_EDGE * 3 / 4,
				BufferedImage.TYPE_INT_RGB);
		for (int x = 0; x < image.getWidth(); x++) {
			for (int y = 0; y < image.getHeight(); y++) {
				image.setRGB(x, y, x * 31 + y * 17);
			}
		}
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		ImageIO.write(image, "jpeg", out);
		return out.toByteArray();
	}

}
