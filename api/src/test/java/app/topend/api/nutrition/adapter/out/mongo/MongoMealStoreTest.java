package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.domain.ConsumptionProposal;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.MealProposal;
import app.topend.api.nutrition.domain.MealVersion;
import com.mongodb.reactivestreams.client.MongoClient;
import com.mongodb.reactivestreams.client.MongoClients;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.testcontainers.containers.GenericContainer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

@DataMongoTest
@Import({ MongoContainerConfig.class, MongoMealStore.class, MongoProposalStore.class, MongoPhotoStore.class })
class MongoMealStoreTest {

	static final Instant LUNCH = Instant.parse("2026-12-22T12:00:00Z");

	@Autowired
	MongoMealStore meals;

	@Autowired
	MongoProposalStore proposals;

	@Autowired
	MongoPhotoStore photos;

	@Autowired
	ReactiveMongoTemplate mongo;

	@Autowired
	GenericContainer<?> mongoContainer;

	static ConsumptionProposal.Item rice(double kcal) {
		return new ConsumptionProposal.Item("rice", 1L, 200, "g", false, kcal,
				new ConsumptionProposal.Macros(new ConsumptionProposal.Fat(1, 0, 0, 0),
						new ConsumptionProposal.Carbs(40, 0, 1, 39), 5),
				List.of(new ConsumptionProposal.Micro("iron", 0.4, "MG")), 0.9);
	}

	static MealProposal proposal(double kcal) {
		List<ConsumptionProposal.Item> items = List.of(rice(kcal));
		return new MealProposal(UUID.randomUUID().toString(), MealProposal.Source.photo, "anthropic",
				"claude-haiku-4-5", 4200, 9000, MealProposal.Status.unconfirmed, items, Meal.Totals.of(items), 0.8,
				null, null, "owner-sub", LUNCH, LUNCH);
	}

	@Test
	void savesVersionsAndReadsThemBackFromAFreshClient() {
		MealProposal proposal = this.proposals.save(proposal(620)).block();
		Meal first = Meal.confirm(UUID.randomUUID().toString(), proposal, LUNCH, List.of(rice(800)), "owner-sub",
				LUNCH);
		this.meals.save(first).block();
		this.meals.save(first.correct(LUNCH, List.of(rice(700)), proposal.totals(), "owner-sub", LUNCH.plusSeconds(60)))
			.block();

		try (MongoClient client = MongoClients.create(MongoContainerConfig.uri(this.mongoContainer))) {
			ReactiveMongoTemplate fresh = new ReactiveMongoTemplate(client, "topend-test");
			MongoMealStore restarted = new MongoMealStore(fresh);
			MongoProposalStore restartedProposals = new MongoProposalStore(fresh);

			Meal latest = restarted.findById(first.id()).block();
			assertThat(latest.version()).isEqualTo(2);
			assertThat(latest.totals().kcal()).isEqualTo(700);
			assertThat(latest.aiError().kcal()).isEqualTo(-80);
			assertThat(latest.changedAt()).isEqualTo(LUNCH.plusSeconds(60));
			assertThat(latest.items().get(0).micros()).containsExactly(new ConsumptionProposal.Micro("iron", 0.4, "MG"));
			assertThat(restarted.versions(first.id()).map(MealVersion::version).collectList().block())
				.containsExactly(1, 2);
			assertThat(restartedProposals.findById(proposal.id()).block()).isEqualTo(proposal);
		}
	}

	@Test
	void deletedMealLeavesLiveReadsButKeepsItsVersions() {
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Instant day = Instant.parse("2026-12-20T08:00:00Z");
		Meal meal = Meal.confirm(UUID.randomUUID().toString(), proposal, day, List.of(rice(500)), "owner-sub", day);
		this.meals.save(meal).block();
		assertThat(this.meals.findLive(day.minusSeconds(1), day.plusSeconds(1)).map(Meal::id).collectList().block())
			.containsExactly(meal.id());

		this.meals.save(meal.delete("owner-sub", day.plusSeconds(5))).block();

		assertThat(this.meals.findLive(day.minusSeconds(1), day.plusSeconds(1)).collectList().block()).isEmpty();
		assertThat(this.meals.findAllLive().map(Meal::id).collectList().block()).doesNotContain(meal.id());
		assertThat(this.meals.versions(meal.id()).map(MealVersion::deleted).collectList().block())
			.containsExactly(false, true);
	}

	@Test
	void photoTheReducerCannotReadIsKeptAsSentAndReadBack() {
		byte[] notAnImage = { 1, 2, 3 };
		String id = this.photos.save(notAnImage).block();

		assertThat(this.photos.find(id).block()).containsExactly(notAnImage);
	}

	@Test
	void exportGivesEveryMealRecordDeletedMealsAndEarlierVersionsIncluded() {
		eraseAll();
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Meal meal = Meal.confirm(UUID.randomUUID().toString(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(meal).block();
		Meal deleted = meal.delete("owner-sub", LUNCH.plusSeconds(5));
		this.meals.save(deleted).block();
		byte[] jpeg = { 1, 2, 3 };
		String photoId = this.photos.save(jpeg).block();

		assertThat(this.meals.kinds()).extracting(Records.Kind::name)
			.containsExactly("meals", "mealVersions");
		assertThat(exported(this.meals, 0)).isEqualTo(List.of(deleted));
		assertThat(exported(this.meals, 1)).hasSize(2)
			.hasSameElementsAs(this.meals.versions(meal.id()).collectList().block());
		assertThat(exported(this.proposals, 0)).isEqualTo(List.of(proposal));
		assertThat(this.photos.kinds().get(0).photos()).isTrue();
		assertThat(exported(this.photos, 0)).singleElement()
			.isInstanceOfSatisfying(Records.Photo.class, photo -> {
				assertThat(photo.id()).isEqualTo(photoId);
				assertThat(photo.jpeg()).containsExactly(jpeg);
			});
	}

	@Test
	void liveCountsTheMealsThatCountAndNoDeletedOne() {
		eraseAll();
		assertThat(this.meals.live().block()).isEqualTo(Records.Live.NOTHING);
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Meal kept = Meal.confirm(UUID.randomUUID().toString(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(kept).block();
		Meal gone = Meal.confirm(UUID.randomUUID().toString(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(gone).block();
		this.meals.save(gone.delete("owner-sub", LUNCH.plusSeconds(5))).block();

		assertThat(this.meals.live().block()).isEqualTo(Records.Live.ofMeals(1));
		assertThat(this.proposals.live().block()).isEqualTo(Records.Live.NOTHING);
	}

	@Test
	void eraseRemovesEveryRecordOfItsOwnKindAndCountsThem() {
		eraseAll();
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Meal meal = Meal.confirm(UUID.randomUUID().toString(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(meal).block();
		this.meals.save(meal.delete("owner-sub", LUNCH.plusSeconds(5))).block();
		String photoId = this.photos.save(new byte[] { 1, 2, 3 }).block();

		assertThat(erase(this.meals)).containsExactly(1L, 2L);
		assertThat(this.meals.findById(meal.id()).blockOptional()).isEmpty();
		assertThat(this.meals.versions(meal.id()).collectList().block()).isEmpty();
		assertThat(this.proposals.findById(proposal.id()).block()).isEqualTo(proposal);

		assertThat(erase(this.proposals)).containsExactly(1L);
		assertThat(this.proposals.findById(proposal.id()).blockOptional()).isEmpty();
		assertThat(this.photos.find(photoId).blockOptional()).isPresent();

		assertThat(erase(this.photos)).containsExactly(1L);
		assertThat(this.photos.find(photoId).blockOptional()).isEmpty();
		assertThat(erase(this.meals)).containsExactly(0L, 0L);
	}

	@Test
	void aRetryAfterAHalfFinishedWriteSucceedsWithTheRightHistory() {
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Meal meal = Meal.confirm(proposal.id(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(meal).block();
		Meal lost = meal.correct(LUNCH, List.of(rice(600)), proposal.totals(), "owner-sub", LUNCH.plusSeconds(5));
		this.mongo.insert(lost.snapshot(), MongoMealStore.VERSIONS).block();

		Meal corrected = this.meals
			.save(meal.correct(LUNCH, List.of(rice(700)), proposal.totals(), "owner-sub", LUNCH.plusSeconds(9)))
			.block();
		assertThat(corrected.version()).isEqualTo(2);
		this.mongo.remove(Query.query(Criteria.where("mealId").is(meal.id()).and("version").is(2)),
				MongoMealStore.VERSIONS).block();
		this.meals.save(corrected.delete("owner-sub", LUNCH.plusSeconds(20))).block();

		assertThat(this.meals.versions(meal.id()).collectList().block()).extracting(MealVersion::version,
				version -> version.totals().kcal(), MealVersion::deleted)
			.containsExactly(tuple(1, 500.0, false), tuple(2, 700.0, false), tuple(3, 700.0, true));
	}

	@Test
	void aVersionAlreadyTakenStoresNothing() {
		MealProposal proposal = this.proposals.save(proposal(500)).block();
		Meal meal = Meal.confirm(proposal.id(), proposal, LUNCH, List.of(rice(500)), "owner-sub", LUNCH);
		this.meals.save(meal).block();
		Meal again = Meal.confirm(proposal.id(), proposal, LUNCH, List.of(rice(900)), "owner-sub", LUNCH);
		assertThat(this.meals.save(again).blockOptional()).isEmpty();

		this.meals.save(meal.correct(LUNCH, List.of(rice(700)), proposal.totals(), "owner-sub", LUNCH)).block();
		assertThat(this.meals.save(meal.correct(LUNCH, List.of(rice(800)), proposal.totals(), "owner-sub", LUNCH))
			.blockOptional()).isEmpty();

		assertThat(this.meals.findById(meal.id()).block().totals().kcal()).isEqualTo(700);
		assertThat(this.meals.versions(meal.id()).map(version -> version.totals().kcal()).collectList().block())
			.containsExactly(500.0, 700.0);
	}

	void eraseAll() {
		List.of(this.meals, this.proposals, this.photos).forEach(MongoMealStoreTest::erase);
	}

	static List<Object> exported(Records store, int kind) {
		return store.kinds().get(kind).all().cast(Object.class).collectList().block();
	}

	static List<Long> erase(Records store) {
		return store.kinds().stream().map(kind -> kind.erase().block()).toList();
	}

}
