package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import app.topend.api.MongoContainerConfig;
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
import org.testcontainers.containers.GenericContainer;

import static org.assertj.core.api.Assertions.assertThat;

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

}
