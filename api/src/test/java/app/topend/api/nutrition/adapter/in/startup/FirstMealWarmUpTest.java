package app.topend.api.nutrition.adapter.in.startup;

import java.time.Duration;
import java.util.List;
import java.util.function.Supplier;

import app.topend.api.nutrition.application.port.out.MealStore;
import app.topend.api.nutrition.application.port.out.PhotoStore;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ApplicationAvailabilityBean;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.support.GenericApplicationContext;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** The first extraction after a start runs before the owner's: once, storing nothing, never in the way. */
@ExtendWith(OutputCaptureExtension.class)
class FirstMealWarmUpTest {

	static final String ON = "--topend.warm-up=true";

	static final String KEY = "--spring.ai.anthropic.api-key=invented-key";

	private final VisionExtractionPort extraction = Mockito.mock(VisionExtractionPort.class);

	private final MealStore meals = Mockito.mock(MealStore.class);

	private final PhotoStore photos = Mockito.mock(PhotoStore.class);

	private final ProposalStore proposals = Mockito.mock(ProposalStore.class);

	private ConfigurableApplicationContext context;

	@AfterEach
	void close() {
		if (this.context != null) {
			this.context.close();
		}
	}

	private void start(Supplier<Mono<VisionExtractionPort.Extraction>> answer, String... args) {
		BDDMockito.given(this.extraction.provider()).willReturn("anthropic");
		BDDMockito.given(this.extraction.extractFromText(BDDMockito.any())).willAnswer(call -> answer.get());
		SpringApplication application = new SpringApplicationBuilder(FirstMealWarmUp.class).web(WebApplicationType.NONE)
			.initializers(started -> {
				GenericApplicationContext beans = (GenericApplicationContext) started;
				beans.registerBean(VisionExtractionPort.class, () -> this.extraction);
				beans.registerBean(MealStore.class, () -> this.meals);
				beans.registerBean(PhotoStore.class, () -> this.photos);
				beans.registerBean(ProposalStore.class, () -> this.proposals);
				beans.registerBean(ApplicationAvailabilityBean.class);
			})
			.build();
		this.context = application.run(args);
	}

	private static Mono<VisionExtractionPort.Extraction> anApple() {
		return Mono.just(new VisionExtractionPort.Extraction(new ConsumptionProposal(List.of(), 1), "a-model", 3000));
	}

	private static void await(CapturedOutput output, String text) throws InterruptedException {
		for (int i = 0; i < 100 && !output.getAll().contains(text); i++) {
			Thread.sleep(50);
		}
		assertThat(output.getAll()).contains(text);
	}

	private boolean accepting() {
		return this.context.getBean(ApplicationAvailability.class)
			.getReadinessState() == ReadinessState.ACCEPTING_TRAFFIC;
	}

	@Test
	void runsOnceAfterReadyAndStoresNothing(CapturedOutput output) throws InterruptedException {
		start(FirstMealWarmUpTest::anApple, ON, KEY);

		await(output, "Warm-up: photo ready");

		assertThat(output.getAll()).contains("Warm-up: extraction ready");
		Mockito.verify(this.extraction, Mockito.times(1)).extractFromText("one apple");
		Mockito.verify(this.extraction, Mockito.never()).extract(BDDMockito.any(), BDDMockito.any());
		Mockito.verifyNoInteractions(this.meals, this.photos, this.proposals);
	}

	@Test
	void aFailingProviderLeavesTheApplicationUp(CapturedOutput output) throws InterruptedException {
		start(() -> Mono.error(new IllegalStateException("bad invented-key")), ON, KEY);

		await(output, "Warm-up: photo ready");

		assertThat(output.getAll()).contains("Warm-up: extraction failed (IllegalStateException)")
			.doesNotContain("invented-key");
		assertThat(accepting()).isTrue();
	}

	@Test
	void aThrowingPortLeavesTheApplicationUp(CapturedOutput output) throws InterruptedException {
		start(() -> {
			throw new IllegalArgumentException("no client");
		}, ON, KEY);

		await(output, "Warm-up: photo ready");

		assertThat(accepting()).isTrue();
	}

	@Test
	void theStartDoesNotWaitForASlowProvider() {
		start(() -> Mono.fromSupplier(() -> {
			try {
				Thread.sleep(Duration.ofSeconds(30));
			}
			catch (InterruptedException stopped) {
				Thread.currentThread().interrupt();
			}
			return null;
		}), ON, KEY);

		assertThat(accepting()).isTrue();
		Mockito.verify(this.extraction, Mockito.timeout(5000)).extractFromText("one apple");
	}

	@Test
	void withoutTheKeyOfTheProviderInUseNothingRuns() throws InterruptedException {
		start(FirstMealWarmUpTest::anApple, ON, "--spring.ai.anthropic.api-key=", "--spring.ai.openai.api-key=invented-key");

		Thread.sleep(300);
		Mockito.verify(this.extraction, Mockito.never()).extractFromText(BDDMockito.any());
	}

	@Test
	void isOffUnlessSwitchedOn() {
		start(FirstMealWarmUpTest::anApple, KEY);

		assertThat(this.context.getBeanProvider(FirstMealWarmUp.class).stream()).isEmpty();
	}

}
