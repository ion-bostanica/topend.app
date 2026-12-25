package app.topend.api.care.adapter.out.mongo;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Map;

import app.topend.api.MongoContainerConfig;
import app.topend.api.care.application.DaysService;
import app.topend.api.care.application.PlansService;
import app.topend.api.care.application.port.out.OwnerZone;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkDraft;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanDraft.DoseDraft;
import app.topend.api.care.domain.PlanDraft.SlotDraft;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.UseDraft;
import app.topend.api.data.application.port.in.DataUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Kind;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** What care saves in a real database, and that export and erase reach all of it (R95). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoPlanStore.class, MongoMarkStore.class, MongoUseStore.class })
class MongoCareRecordsTest {

	static final String OWNER = "owner-sub";

	static final Instant NOW = Instant.parse("2026-12-23T12:20:00Z");

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	@Autowired
	MongoPlanStore plans;

	@Autowired
	MongoMarkStore marks;

	@Autowired
	MongoUseStore uses;

	@Autowired
	List<Records> stores;

	@Autowired
	ReactiveMongoTemplate mongo;

	PlansService planning;

	DaysService days;

	@BeforeEach
	void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.flatMap(this.mongo::dropCollection)
			.blockLast();
		OwnerZone zone = () -> Mono.just(ZoneId.of("Europe/Berlin"));
		Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
		this.planning = new PlansService(this.plans, zone, clock);
		this.days = new DaysService(this.plans, this.marks, this.uses, zone, clock);
	}

	private void saveThroughEveryUseCase() {
		this.planning.create("skm", "skm-1", plan("routine", "daily"), OWNER).block();
		this.planning.change("skm", "skm-2", plan("routine", "daily"), OWNER).block();
		this.planning.create("ibu", "ibu-1", plan("medication", "need"), OWNER).block();
		this.planning.create("old", "old-1", plan("medication", "daily"), OWNER).block();
		this.planning.stop("old", "old-2", TODAY, OWNER).block();
		this.planning.remove("old", "old-3", OWNER).block();
		this.days.mark(mark("m1", null, "done"), OWNER).block();
		this.days.mark(mark("m2", "m1", "open"), OWNER).block();
		this.days.use(use("u-1", null, false), OWNER).block();
		this.days.use(use("u-2", "u-1", true), OWNER).block();
	}

	private static PlanDraft plan(String kind, String schedule) {
		return new PlanDraft(TODAY, kind, "Name", null, null, "mg", List.of(new DoseDraft(TODAY, 400.0)), schedule,
				null, null, List.of(new SlotDraft("morning", "07:30")), null,
				List.of(new PlanVersion.Step("a", "Cleanse"), new PlanVersion.Step("b", "Moisturise")));
	}

	private static MarkDraft mark(String id, String after, String state) {
		return new MarkDraft(id, after, "skm", "skm-2", TODAY, "morning", state, null, 0L);
	}

	private static UseDraft use(String id, String after, boolean removed) {
		return new UseDraft(id, after, "u", "ibu", "ibu-1", TODAY, "09:10", 400.0, "mg", removed, 0L);
	}

	@Test
	void everyCollectionBelongsToExactlyOneKindWithEveryRecordInItsExport() {
		saveThroughEveryUseCase();
		List<Kind> kinds = this.stores.stream().flatMap(store -> store.kinds().stream()).toList();

		assertThat(this.stores).extracting(Records::part).containsOnly(DataUseCase.Part.care);
		assertThat(kinds).extracting(Kind::name).containsExactlyInAnyOrder("planVersions", "careMarks", "careUses");
		assertThat(this.mongo.getCollectionNames().filter(name -> !name.startsWith("system.")).collectList().block())
			.containsExactlyInAnyOrderElementsOf(kinds.stream().map(Kind::collection).toList());
		Map<String, Long> counts = Map.of("planVersions", 6L, "careMarks", 2L, "careUses", 2L);
		for (Kind kind : kinds) {
			assertThat(this.mongo.findAll(Document.class, kind.collection()).collectList().block())
				.allSatisfy(saved -> assertThat(saved.get(kind.savedAt().getFirst())).isInstanceOf(Date.class));
			assertThat(kind.all().count().block()).isEqualTo(counts.get(kind.name()));
			assertThat(kind.erase().block()).isEqualTo(counts.get(kind.name()));
			assertThat(kind.all().count().block()).isZero();
		}
	}

	@Test
	void theExportKeepsEveryStateOfAMark() {
		saveThroughEveryUseCase();

		List<Mark> exported = this.marks.kinds().getFirst().all().cast(Mark.class).collectList().block();

		assertThat(exported).extracting(Mark::state).containsExactly(MarkState.done, MarkState.open);
		assertThat(exported).extracting(Mark::author).containsOnly(OWNER);
	}

	@Test
	void theDaysAskedForAreReadAndAMarkSentTwiceAtOnceIsSavedOnce() {
		this.planning.create("skm", "skm-2", plan("routine", "daily"), OWNER).block();

		assertThat(Flux.merge(this.days.mark(mark("m1", null, "done"), OWNER),
				this.days.mark(mark("m1", null, "done"), OWNER)).collectList().block())
			.containsExactlyInAnyOrder(false, true);

		List<CareDay> read = this.days.days(TODAY.minusDays(1), TODAY).block().days();
		assertThat(read.getFirst().items()).isEmpty();
		assertThat(read.getLast().items()).singleElement()
			.satisfies(item -> assertThat(item.mark().id()).isEqualTo("m1"));
		assertThat(this.marks.between(TODAY.minusDays(3), TODAY.minusDays(1)).collectList().block()).isEmpty();
		assertThat(this.marks.between(TODAY, TODAY).collectList().block()).hasSize(1);
	}

}
