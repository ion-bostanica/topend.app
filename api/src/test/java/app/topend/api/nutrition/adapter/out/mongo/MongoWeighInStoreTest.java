package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.WeighInsService;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.weight.WeighIn;
import app.topend.api.nutrition.domain.weight.WeighInDraft;
import app.topend.api.nutrition.domain.weight.WeighIns;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Flux;

import static org.assertj.core.api.Assertions.assertThat;

/** What the weigh-ins save in a real database, and that export and erase reach all of it (R129, R151). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoWeighInStore.class, MongoProfileStore.class })
class MongoWeighInStoreTest {

	static final String OWNER = "owner-sub";

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final Instant NOW = Instant.parse("2026-12-30T12:20:00Z");

	@Autowired
	MongoWeighInStore store;

	@Autowired
	MongoProfileStore profiles;

	@Autowired
	ReactiveMongoTemplate mongo;

	WeighInsService service;

	@BeforeEach
	void aProfile() {
		this.mongo.dropCollection(MongoWeighInStore.WEIGH_INS).block();
		this.mongo.dropCollection(MongoProfileStore.VERSIONS).block();
		this.profiles
			.save(new Profile("typed-1", 180, LocalDate.of(1996, 6, 1), Profile.Sex.male, 82, TODAY.minusDays(9), "UTC",
					OWNER, NOW.minusSeconds(777_600)))
			.block();
		this.service = new WeighInsService(this.store, this.profiles, Clock.fixed(NOW, ZoneOffset.UTC));
	}

	private static WeighInDraft draft(String id, LocalDate date, double kg, LocalDate movedFrom) {
		return new WeighInDraft(id, null, date, kg, movedFrom, 0L, null, null);
	}

	@Test
	void theExportHoldsEveryRecordAndTheEraseRemovesThemWithTheTargets() {
		this.service.save(draft("w-1", TODAY, 80, null), OWNER).block();
		this.service.save(draft("w-2", TODAY, 79.5, null), OWNER).block();
		this.service.save(draft("w-3", TODAY.minusDays(1), 79.5, TODAY), OWNER).block();
		this.service.remove(TODAY.minusDays(1), "w-4", OWNER).block();
		Records.Kind kind = this.store.kinds().getFirst();

		assertThat(this.service.weighIns().block()).containsExactly(new WeighIns.Weighed("typed-1", TODAY.minusDays(9), 82));
		assertThat(this.store.part()).isEqualTo(DataUseCase.Part.targets);
		assertThat(this.store.live().block()).isEqualTo(Records.Live.ofBodyData(true));
		assertThat(kind.name()).isEqualTo("weighIns");
		assertThat(kind.all().cast(WeighIn.class).map(WeighIn::id).collectList().block())
			.containsExactly("w-1", "w-2", "w-3", "w-4");
		assertThat(kind.erase().block()).isEqualTo(4);
		assertThat(this.store.live().block()).isEqualTo(Records.Live.NOTHING);
	}

	@Test
	void aWeighInSentTwiceAtOnceIsSavedOnce() {
		WeighInDraft draft = draft("w-1", TODAY, 80, null);

		assertThat(Flux.merge(this.service.save(draft, OWNER), this.service.save(draft, OWNER))
			.map(saved -> saved.repeated())
			.collectList()
			.block()).containsExactlyInAnyOrder(false, true);
		assertThat(this.store.all().collectList().block()).hasSize(1);
	}

}
