package app.topend.api.care.adapter.out.mongo;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;

import app.topend.api.MongoContainerConfig;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.application.port.in.PlansUseCase.Saved;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanDraft.DoseDraft;
import app.topend.api.care.domain.PlanDraft.SlotDraft;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

@DataMongoTest
@Import({ MongoContainerConfig.class, MongoPlanStore.class })
class MongoPlanStoreTest {

	static final String OWNER = "owner-sub";

	static final Instant NOW = Instant.parse("2026-12-23T12:20:00.123456Z");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	@Autowired
	MongoPlanStore store;

	@Autowired
	ReactiveMongoTemplate mongo;

	@BeforeEach
	void empty() {
		this.mongo.dropCollection(MongoPlanStore.VERSIONS).block();
	}

	private PlansService service(Instant now) {
		return new PlansService(this.store, () -> Mono.just(ZoneId.of("Europe/Berlin")),
				Clock.fixed(now, ZoneOffset.UTC));
	}

	private static PlanDraft course(LocalDate from, String name, double amount) {
		return new PlanDraft(from, "medication", name, "Course", "With breakfast", "mg",
				List.of(new DoseDraft(from, amount), new DoseDraft(from.plusDays(3), amount / 2)), "days",
				List.of("WEDNESDAY", "SATURDAY"), null, List.of(new SlotDraft("morning", "07:30")),
				from.plusDays(20), null);
	}

	@Test
	void aVersionReadsBackAsItWasSaved() {
		service(NOW).create("pre", "v1", course(TODAY, "Prednisolone", 10), OWNER).block();

		PlanVersion saved = this.store.find("v1").block();

		assertThat(saved.from()).isEqualTo(TODAY);
		assertThat(saved.savedOn()).isEqualTo(TODAY);
		assertThat(saved.end()).isEqualTo(TODAY.plusDays(20));
		assertThat(saved.weekdays()).containsExactly(DayOfWeek.WEDNESDAY, DayOfWeek.SATURDAY);
		assertThat(saved.parts().getFirst().time()).isEqualTo(LocalTime.of(7, 30));
		assertThat(saved.doses()).containsExactly(new PlanVersion.Dose(TODAY, 10),
				new PlanVersion.Dose(TODAY.plusDays(3), 5));
		assertThat(saved.savedAt()).isEqualTo(Instant.parse("2026-12-23T12:20:00.123Z"));
	}

	@Test
	void twoVersionsSentAtOnceAreBothSavedAndARepeatedOneOnce() {
		PlansService service = service(NOW);
		service.create("pre", "v1", course(TODAY, "Prednisolone", 10), OWNER).block();

		List<Saved> saved = Flux
			.merge(service.change("pre", "v2", course(TODAY.plusDays(1), "Prednisolone", 8), OWNER),
					service.change("pre", "v3", course(TODAY.plusDays(2), "Prednisolone", 6), OWNER))
			.collectList()
			.block();
		assertThat(saved).extracting(Saved::repeated).containsOnly(false);

		List<Saved> same = Flux
			.merge(service.change("pre", "v4", course(TODAY.plusDays(1), "Prednisolone", 8), OWNER),
					service.change("pre", "v4", course(TODAY.plusDays(1), "Prednisolone", 8), OWNER))
			.collectList()
			.block();
		assertThat(same).extracting(Saved::repeated).containsExactlyInAnyOrder(false, true);
		assertThat(this.store.all().map(PlanVersion::id).collectList().block()).containsExactlyInAnyOrder("v1", "v2",
				"v3", "v4");
	}

	@Test
	void theExportHoldsEveryRecordAndTheEraseTakesThemAll() {
		service(NOW).create("pre", "v1", course(TODAY, "Prednisolone", 10), OWNER).block();
		service(NOW.plusSeconds(60)).change("pre", "v2", course(TODAY, "Prednisolone", 5), OWNER).block();
		service(NOW.plusSeconds(120)).stop("pre", "v3", TODAY, OWNER).block();
		service(NOW.plusSeconds(180)).remove("pre", "v4", OWNER).block();
		service(NOW.plusSeconds(240)).create("mag", "m1", course(TODAY, "Magnesium", 300), OWNER).block();
		service(NOW.plusSeconds(300)).change("mag", "m2", course(TODAY.plusDays(1), "Magnesium B6", 300), OWNER)
			.block();

		assertThat(this.store.live().block()).isEqualTo(Records.Live.ofPlans(List.of("Magnesium B6")));
		assertThat(service(NOW).plans().block().plans()).extracting(Plan::id).containsExactly("mag");
		assertThat(this.store.part()).isEqualTo(DataUseCase.Part.care);
		assertThat(this.store.kinds()).singleElement().satisfies(kind -> {
			assertThat(kind.name()).isEqualTo("planVersions");
			assertThat(kind.collection()).isEqualTo("plan_versions");
			assertThat(kind.savedAt()).containsExactly("savedAt");
		});
		Records.Kind versions = this.store.kinds().getFirst();
		List<PlanVersion> exported = versions.all().cast(PlanVersion.class).collectList().block();
		assertThat(exported).extracting(PlanVersion::id).containsExactly("v1", "v2", "v3", "v4", "m1", "m2");
		assertThat(exported).extracting(PlanVersion::author).containsOnly(OWNER);
		assertThat(exported).extracting(PlanVersion::savedAt).doesNotContainNull();

		assertThat(versions.erase().block()).isEqualTo(6);
		assertThat(this.store.all().collectList().block()).isEmpty();
		assertThat(this.store.live().block()).isEqualTo(Records.Live.NOTHING);
	}

}
