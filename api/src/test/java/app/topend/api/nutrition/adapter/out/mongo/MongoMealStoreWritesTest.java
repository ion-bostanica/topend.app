package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Supplier;
import java.util.stream.IntStream;

import app.topend.api.nutrition.application.ConsumptionService;
import app.topend.api.nutrition.application.port.out.PhotoStore;
import app.topend.api.nutrition.application.port.out.ProposalStore;
import app.topend.api.nutrition.application.port.out.VisionExtractionPort;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.MealVersion;
import com.mongodb.client.result.UpdateResult;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.ReplaceOptions;
import org.springframework.data.mongodb.core.query.Query;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

/** Every single write of a meal can fail once: the retry succeeds and the history is right. No MongoDB needed. */
class MongoMealStoreWritesTest {

	static final Instant LUNCH = MongoMealStoreTest.LUNCH;

	private final Map<String, Meal> latest = new TreeMap<>();

	private final Map<String, MealVersion> versions = new TreeMap<>();

	private final ReactiveMongoTemplate mongo = Mockito.mock(ReactiveMongoTemplate.class);

	private final MongoMealStore store = new MongoMealStore(this.mongo);

	private final MealProposal proposal = MongoMealStoreTest.proposal(500);

	private final Meal first = Meal.confirm(this.proposal.id(), this.proposal, LUNCH,
			List.of(MongoMealStoreTest.rice(500)), "owner-sub", LUNCH);

	private int writesUntilFailure = -1;

	@BeforeEach
	void aMongoOfTwoMaps() {
		BDDMockito.given(this.mongo.insert(BDDMockito.any(Object.class), BDDMockito.anyString()))
			.willAnswer(call -> write(() -> put(call.getArgument(0), true)));
		BDDMockito.given(this.mongo.save(BDDMockito.any(Object.class), BDDMockito.anyString()))
			.willAnswer(call -> write(() -> put(call.getArgument(0), false)));
		BDDMockito.given(this.mongo.findById(BDDMockito.any(), BDDMockito.eq(Meal.class), BDDMockito.anyString()))
			.willAnswer(call -> Mono.fromSupplier(() -> this.latest.get(call.<String>getArgument(0))));
		BDDMockito.given(this.mongo.replace(BDDMockito.any(Query.class), BDDMockito.any(Meal.class),
				BDDMockito.any(ReplaceOptions.class), BDDMockito.anyString()))
			.willAnswer(call -> write(() -> {
				Document wanted = call.<Query>getArgument(0).getQueryObject();
				Meal stored = this.latest.get(wanted.getString("_id"));
				boolean matches = stored != null && wanted.getInteger("version") == stored.version();
				if (matches) {
					put(call.getArgument(1), false);
				}
				return UpdateResult.acknowledged(matches ? 1 : 0, matches ? 1L : 0L, null);
			}));
	}

	@Test
	void aCorrectionSucceedsAfterAnyOfItsWritesFailedOnce() {
		for (int failing = 0; failing < 3; failing++) {
			this.latest.clear();
			this.versions.clear();
			this.store.save(this.first).block();
			this.writesUntilFailure = failing;
			boolean failed = this.store.save(corrected(this.first, 600)).map(saved -> false).onErrorReturn(true).block();
			this.writesUntilFailure = -1;

			Meal current = this.store.findById(this.first.id()).block();
			Meal changed = this.store.save(corrected(current, 700)).block();
			this.store.save(changed.delete("owner-sub", LUNCH.plusSeconds(20))).block();

			assertThat(this.latest.get(this.first.id()).deleted()).isTrue();
			assertThat(this.versions.values()).extracting(MealVersion::version)
				.containsExactlyElementsOf(IntStream.rangeClosed(1, changed.version() + 1).boxed().toList());
			assertThat(this.versions.values()).extracting(MealVersion::version, version -> version.totals().kcal())
				.contains(tuple(1, 500.0), tuple(changed.version(), 700.0), tuple(changed.version() + 1, 700.0));
			assertThat(this.versions.values()).filteredOn(version -> version.totals().kcal() == 600)
				.hasSize(current.version() - 1);
			assertThat(failed || failing == 2).isTrue();
		}
	}

	@Test
	void aDeleteSucceedsAfterAnyOfItsWritesFailedOnce() {
		ConsumptionService service = new ConsumptionService(Mockito.mock(VisionExtractionPort.class),
				Mockito.mock(ProposalStore.class), this.store, Mockito.mock(PhotoStore.class));
		for (int failing = 0; failing < 3; failing++) {
			this.latest.clear();
			this.versions.clear();
			this.store.save(this.first).block();
			this.writesUntilFailure = failing;
			assertThatThrownBy(() -> service.delete(this.first.id(), "owner-sub").block()).hasMessage("write failed");
			this.writesUntilFailure = -1;

			service.delete(this.first.id(), "owner-sub").block();

			assertThat(this.latest.get(this.first.id()).deleted()).isTrue();
			assertThat(this.versions.values()).extracting(MealVersion::version, MealVersion::deleted)
				.containsExactly(tuple(1, false), tuple(2, true));
		}
	}

	@Test
	void aSecondConfirmOfTheSameProposalStoresNothing() {
		this.store.save(this.first).block();

		assertThat(this.store.save(Meal.confirm(this.first.id(), this.proposal, LUNCH,
				List.of(MongoMealStoreTest.rice(900)), "owner-sub", LUNCH)).blockOptional()).isEmpty();

		assertThat(this.latest.get(this.first.id()).totals().kcal()).isEqualTo(500);
		assertThat(this.versions.values()).extracting(version -> version.totals().kcal()).containsExactly(500.0);
	}

	@Test
	void aFailedFirstWriteStoresNoMeal() {
		this.writesUntilFailure = 0;

		assertThatThrownBy(() -> this.store.save(this.first).block()).hasMessage("write failed");

		assertThat(this.latest).isEmpty();
		assertThat(this.versions).isEmpty();
	}

	private Meal corrected(Meal meal, double kcal) {
		return meal.correct(LUNCH, List.of(MongoMealStoreTest.rice(kcal)), this.proposal.totals(), "owner-sub",
				LUNCH.plusSeconds(5));
	}

	private <T> Mono<T> write(Supplier<T> write) {
		return Mono.fromSupplier(() -> {
			if (this.writesUntilFailure-- == 0) {
				throw new IllegalStateException("write failed");
			}
			return write.get();
		});
	}

	private Object put(Object record, boolean insert) {
		if (record instanceof Meal meal) {
			taken(insert && this.latest.containsKey(meal.id()));
			this.latest.put(meal.id(), meal);
		}
		else if (record instanceof MealVersion version) {
			taken(insert && this.versions.containsKey(version.id()));
			this.versions.put(version.id(), version);
		}
		return record;
	}

	private static void taken(boolean taken) {
		if (taken) {
			throw new DuplicateKeyException("E11000 duplicate key");
		}
	}

}
