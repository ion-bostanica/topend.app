package app.topend.api.nutrition;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import app.topend.api.nutrition.application.ConsumptionService;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.out.MealStore;
import app.topend.api.nutrition.application.port.out.PhotoStore;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.AiError;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.MealVersion;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;
import reactor.core.publisher.Sinks;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ConsumptionServiceTest {

	static final Instant NOW = Instant.parse("2026-12-22T12:00:00Z");

	static final String OWNER = "owner-sub";

	private final VisionExtractionPort extractionPort = Mockito.mock(VisionExtractionPort.class);

	private final FakeProposals proposals = new FakeProposals();

	private final FakeMeals meals = new FakeMeals();

	private final FakePhotos photos = new FakePhotos();

	private final ConsumptionService service = new ConsumptionService(extractionPort, proposals, meals, photos,
			Duration.ofMillis(200), Clock.fixed(NOW, ZoneOffset.UTC));

	ConsumptionServiceTest() {
		BDDMockito.given(extractionPort.provider()).willReturn("anthropic");
	}

	static ConsumptionProposal.Item item(String name, double kcal, double protein) {
		return new ConsumptionProposal.Item(name, 1L, 100, "g", false, kcal,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(10, 0, 0, 0),
						new ConsumptionProposal.Carbs(50, 0, 0, 0), protein),
				List.of(), 0.9);
	}

	private void aiAnswers(double kcal) {
		VisionExtractionPort.Extraction extraction = new VisionExtractionPort.Extraction(
				new ConsumptionProposal(List.of(item("pasta", kcal, 20)), 0.8), "claude-haiku-4-5", 9100);
		BDDMockito.given(extractionPort.extract(BDDMockito.any(), BDDMockito.any())).willReturn(Mono.just(extraction));
		BDDMockito.given(extractionPort.extractFromText(BDDMockito.any())).willReturn(Mono.just(extraction));
	}

	private Meal confirmedPhotoMeal(double proposedKcal, double confirmedKcal, Instant eatenAt) {
		aiAnswers(proposedKcal);
		MealProposal proposal = service.proposeFromPhoto(new byte[] { 1 }, "image/jpeg", null, OWNER).block();
		return service.confirm(proposal.id(), eatenAt, List.of(item("pasta", confirmedKcal, 30)), OWNER).block();
	}

	@Test
	void photoProposalIsStoredUnconfirmedWithItsCostAndNeverCountsInDays() {
		aiAnswers(620);

		MealProposal proposal = service.proposeFromPhoto(new byte[] { 1, 2 }, "image/jpeg", NOW.minusSeconds(30), OWNER)
			.block();

		assertThat(proposal.status()).isEqualTo(MealProposal.Status.unconfirmed);
		assertThat(proposal.source()).isEqualTo(MealProposal.Source.photo);
		assertThat(proposal.provider()).isEqualTo("anthropic");
		assertThat(proposal.model()).isEqualTo("claude-haiku-4-5");
		assertThat(proposal.tokens()).isEqualTo(9100);
		assertThat(proposal.durationMs()).isGreaterThanOrEqualTo(0);
		assertThat(proposal.totals().kcal()).isEqualTo(620);
		assertThat(proposal.photoId()).isNotNull();
		assertThat(proposal.takenAt()).isEqualTo(NOW.minusSeconds(30));
		assertThat(proposal.author()).isEqualTo(OWNER);
		assertThat(proposals.store).containsEntry(proposal.id(), proposal);
		assertThat(photos.store).containsKey(proposal.photoId());
		assertThat(meals.latest).isEmpty();
		assertThat(service.days(LocalDate.of(2026, 12, 22), LocalDate.of(2026, 12, 22), ZoneOffset.UTC).block())
			.singleElement()
			.satisfies(day -> assertThat(day.totals().kcal()).isZero());
	}

	@Test
	void typedProposalHasTheSameShapeWithSourceTypedAndItsText() {
		aiAnswers(400);

		MealProposal proposal = service.proposeFromText("two eggs and toast", OWNER).block();

		assertThat(proposal.source()).isEqualTo(MealProposal.Source.typed);
		assertThat(proposal.text()).isEqualTo("two eggs and toast");
		assertThat(proposal.photoId()).isNull();
		assertThat(proposal.items()).hasSize(1);
		assertThat(proposal.tokens()).isEqualTo(9100);
		assertThat(photos.store).isEmpty();
	}

	@Test
	void proposalPastTheCeilingTimesOutAndStoresNothing() {
		BDDMockito.given(extractionPort.extract(BDDMockito.any(), BDDMockito.any()))
			.willReturn(Mono.<VisionExtractionPort.Extraction>never());

		assertThatThrownBy(() -> service.proposeFromPhoto(new byte[] { 1 }, "image/jpeg", null, OWNER).block())
			.isInstanceOf(ConsumptionUseCase.ProposalTimedOut.class);
		assertThat(proposals.store).isEmpty();
		assertThat(meals.latest).isEmpty();
		assertThat(photos.store).isEmpty();
	}

	@Test
	void noFoodFoundIsAStoredProposalWithoutItems() {
		BDDMockito.given(extractionPort.extractFromText(BDDMockito.any()))
			.willReturn(Mono.just(new VisionExtractionPort.Extraction(new ConsumptionProposal(List.of(), 0.1),
					"gpt-5-mini", 300)));

		MealProposal proposal = service.proposeFromText("a chair", OWNER).block();

		assertThat(proposal.items()).isEmpty();
		assertThat(proposal.totals()).isEqualTo(Meal.Totals.ZERO);
		assertThat(proposals.store).containsKey(proposal.id());
	}

	@Test
	void confirmLinksTheMealToItsProposalAndMarksTheProposalConfirmed() {
		Meal meal = confirmedPhotoMeal(620, 800, NOW);

		assertThat(meal.version()).isEqualTo(1);
		assertThat(meal.author()).isEqualTo(OWNER);
		assertThat(meal.source()).isEqualTo(MealProposal.Source.photo);
		assertThat(proposals.store.get(meal.proposalId()).status()).isEqualTo(MealProposal.Status.confirmed);
		assertThat(meal.changedAt()).isNull();
		assertThatThrownBy(() -> service.confirm(meal.proposalId(), NOW, List.of(item("x", 1, 1)), OWNER).block())
			.isInstanceOf(ConsumptionUseCase.Conflict.class);
	}

	@Test
	void twoConfirmsAtTheSameMomentStoreOneMeal() {
		aiAnswers(620);
		String id = service.proposeFromText("pasta", OWNER).block().id();
		proposals.holdReadsUntil(2);

		List<Object> answers = Flux
			.merge(service.confirm(id, NOW, List.of(item("pasta", 600, 20)), OWNER).cast(Object.class).onErrorResume(Mono::just),
					service.confirm(id, NOW, List.of(item("pasta", 700, 20)), OWNER)
						.cast(Object.class)
						.onErrorResume(Mono::just))
			.collectList()
			.block(Duration.ofSeconds(5));

		assertThat(meals.latest).hasSize(1);
		assertThat(meals.history).hasSize(1);
		assertThat(answers).hasSize(2).hasAtLeastOneElementOfType(Meal.class);
		assertThat(answers).hasAtLeastOneElementOfType(ConsumptionUseCase.Conflict.class);
		assertThat(proposals.store.get(id).status()).isEqualTo(MealProposal.Status.confirmed);
	}

	@Test
	void aMealThatCouldNotBeStoredLeavesTheProposalToConfirmAgain() {
		aiAnswers(620);
		String id = service.proposeFromText("pasta", OWNER).block().id();
		meals.failNextSave = true;

		assertThatThrownBy(() -> service.confirm(id, NOW, List.of(item("pasta", 600, 20)), OWNER).block())
			.hasMessage("store down");
		assertThat(proposals.store.get(id).status()).isEqualTo(MealProposal.Status.unconfirmed);

		assertThat(service.confirm(id, NOW, List.of(item("pasta", 600, 20)), OWNER).block()).isNotNull();
		assertThat(meals.latest).hasSize(1);
	}

	@Test
	void aProposalWhoseMealIsStoredIsSettledAlsoWhenMarkingItFailed() {
		aiAnswers(620);
		String confirmed = service.proposeFromText("pasta", OWNER).block().id();
		String discarded = service.proposeFromText("rice", OWNER).block().id();
		for (String id : List.of(confirmed, discarded)) {
			proposals.failNextSave = true;
			assertThatThrownBy(() -> service.confirm(id, NOW, List.of(item("pasta", 600, 20)), OWNER).block())
				.hasMessage("store down");
		}

		assertThatThrownBy(() -> service.confirm(confirmed, NOW, List.of(item("pasta", 600, 20)), OWNER).block())
			.isInstanceOf(ConsumptionUseCase.Conflict.class);
		assertThatThrownBy(() -> service.reject(discarded).block()).isInstanceOf(ConsumptionUseCase.Conflict.class);

		assertThat(meals.latest).hasSize(2);
		assertThat(proposals.store.values()).extracting(MealProposal::status)
			.containsOnly(MealProposal.Status.confirmed);
	}

	@Test
	void rejectKeepsTheProposalAsRejected() {
		aiAnswers(300);
		MealProposal proposal = service.proposeFromText("soup", OWNER).block();

		service.reject(proposal.id()).block();

		assertThat(proposals.store.get(proposal.id()).status()).isEqualTo(MealProposal.Status.rejected);
		assertThat(meals.latest).isEmpty();
		assertThatThrownBy(() -> service.reject("missing").block()).isInstanceOf(ConsumptionUseCase.NotFound.class);
	}

	@Test
	void aiErrorIsProposalMinusMealAndPhotoAverageCountsIt() {
		Meal meal = confirmedPhotoMeal(620, 800, NOW);

		assertThat(meal.aiError().kcal()).isEqualTo(-180);
		assertThat(meal.aiError().proteinG()).isEqualTo(-10);

		aiAnswers(500);
		MealProposal typed = service.proposeFromText("rice bowl", OWNER).block();
		service.confirm(typed.id(), NOW, List.of(item("rice", 450, 20)), OWNER).block();

		AiError.Averages averages = service.aiError().block();
		assertThat(averages.photo()).isEqualTo(new AiError.Average(1, -180, 180));
		assertThat(averages.typed()).isEqualTo(new AiError.Average(1, 50, 50));
	}

	@Test
	void correctionSavesVersionTwoAndKeepsVersionOne() {
		Meal meal = confirmedPhotoMeal(620, 800, NOW);

		Meal corrected = service.correct(meal.id(), null, List.of(item("pasta", 700, 30)), OWNER).block();

		assertThat(corrected.version()).isEqualTo(2);
		assertThat(corrected.changedAt()).isEqualTo(NOW);
		assertThat(corrected.eatenAt()).isEqualTo(meal.eatenAt());
		assertThat(corrected.aiError().kcal()).isEqualTo(-80);
		assertThat(meals.versions(meal.id()).map(MealVersion::totals).map(Meal.Totals::kcal).collectList().block())
			.containsExactly(800.0, 700.0);
		assertThat(service.days(LocalDate.of(2026, 12, 22), LocalDate.of(2026, 12, 22), ZoneOffset.UTC).block()
			.get(0)
			.totals()
			.kcal()).isEqualTo(700);
	}

	@Test
	void deletedMealLeavesDaysAndAiErrorButStaysStored() {
		Meal meal = confirmedPhotoMeal(620, 800, NOW);

		service.delete(meal.id(), OWNER).block();

		assertThat(service.days(LocalDate.of(2026, 12, 22), LocalDate.of(2026, 12, 22), ZoneOffset.UTC).block()
			.get(0)
			.meals()).isEmpty();
		assertThat(service.aiError().block().photo().count()).isZero();
		assertThat(meals.latest.get(meal.id()).deleted()).isTrue();
		assertThat(meals.versions(meal.id()).collectList().block()).hasSize(2);
		assertThatThrownBy(() -> service.correct(meal.id(), null, List.of(item("x", 1, 1)), OWNER).block())
			.isInstanceOf(ConsumptionUseCase.Conflict.class);
	}

	@Test
	void deletingADeletedMealAgainIsDoneAndAddsNoVersion() {
		Meal meal = confirmedPhotoMeal(620, 800, NOW);
		service.delete(meal.id(), OWNER).block();

		assertThat(service.delete(meal.id(), OWNER).blockOptional()).isEmpty();

		assertThat(meals.versions(meal.id()).collectList().block()).hasSize(2);
	}

	@Test
	void daysGroupMealsByLocalDateInTheOwnersZone() {
		ZoneId bucharest = ZoneId.of("Europe/Bucharest");
		confirmedPhotoMeal(500, 500, Instant.parse("2026-12-21T22:30:00Z"));
		confirmedPhotoMeal(300, 300, Instant.parse("2026-12-21T12:00:00Z"));

		List<ConsumptionUseCase.Day> days = service.days(LocalDate.of(2026, 12, 21), LocalDate.of(2026, 12, 22),
				bucharest)
			.block();

		assertThat(days).extracting(ConsumptionUseCase.Day::date)
			.containsExactly(LocalDate.of(2026, 12, 21), LocalDate.of(2026, 12, 22));
		assertThat(days.get(0).totals().kcal()).isEqualTo(300);
		assertThat(days.get(1).totals().kcal()).isEqualTo(500);
	}

	static final class FakeProposals implements ProposalStore {

		final Map<String, MealProposal> store = new LinkedHashMap<>();

		boolean failNextSave;

		private int awaited;

		private Sinks.Empty<Void> held;

		void holdReadsUntil(int readers) {
			awaited = readers;
			held = Sinks.empty();
		}

		@Override
		public Mono<MealProposal> save(MealProposal proposal) {
			if (failNextSave) {
				failNextSave = false;
				return Mono.error(new IllegalStateException("store down"));
			}
			store.put(proposal.id(), proposal);
			return Mono.just(proposal);
		}

		@Override
		public Mono<MealProposal> findById(String id) {
			MealProposal read = store.get(id);
			if (held == null) {
				return Mono.justOrEmpty(read);
			}
			if (--awaited == 0) {
				held.tryEmitEmpty();
			}
			return held.asMono().then(Mono.justOrEmpty(read));
		}

	}

	static final class FakeMeals implements MealStore {

		final Map<String, Meal> latest = new LinkedHashMap<>();

		final List<MealVersion> history = new ArrayList<>();

		boolean failNextSave;

		@Override
		public Mono<Meal> save(Meal meal) {
			if (failNextSave) {
				failNextSave = false;
				return Mono.error(new IllegalStateException("store down"));
			}
			Meal stored = latest.get(meal.id());
			if (meal.version() != (stored == null ? 1 : stored.version() + 1)) {
				return Mono.empty();
			}
			history.add(meal.snapshot());
			latest.put(meal.id(), meal);
			return Mono.just(meal);
		}

		@Override
		public Mono<Void> completeHistory(Meal latest) {
			return Mono.fromRunnable(() -> {
				if (history.stream().noneMatch(version -> version.id().equals(latest.snapshot().id()))) {
					history.add(latest.snapshot());
				}
			});
		}

		@Override
		public Mono<Meal> findById(String id) {
			return Mono.justOrEmpty(latest.get(id));
		}

		@Override
		public Flux<Meal> findLive(Instant from, Instant to) {
			return findAllLive().filter(meal -> !meal.eatenAt().isBefore(from) && meal.eatenAt().isBefore(to));
		}

		@Override
		public Flux<Meal> findAllLive() {
			return Flux.fromIterable(List.copyOf(latest.values()))
				.filter(meal -> !meal.deleted() && meal.proposalId() != null)
				.sort(Comparator.comparing(Meal::eatenAt));
		}

		@Override
		public Flux<MealVersion> versions(String mealId) {
			return Flux.fromIterable(history).filter(version -> version.mealId().equals(mealId));
		}

	}

	static final class FakePhotos implements PhotoStore {

		final Map<String, byte[]> store = new LinkedHashMap<>();

		@Override
		public Mono<String> save(byte[] photo) {
			String id = UUID.randomUUID().toString();
			store.put(id, photo);
			return Mono.just(id);
		}

		@Override
		public Mono<byte[]> find(String id) {
			return Mono.justOrEmpty(store.get(id));
		}

	}

}
