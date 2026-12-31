package app.topend.api.dependency.adapter.out.mongo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.DataService;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.in.EraseUseCase.Erased;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.data.application.port.out.Records.Live;
import app.topend.api.dependency.application.DependencyService;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Tracks;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.UseDraft;
import app.topend.api.device.Refused;
import app.topend.api.nutrition.adapter.out.mongo.MongoWeighInStore;
import app.topend.api.nutrition.domain.weight.WeighIn;
import org.bson.Document;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import reactor.core.publisher.Mono;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** What tracks save in a real database, and that export, erase and undo reach all of it (R151). */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoTrackStore.class, MongoTrackUseStore.class, MongoWeighInStore.class })
class MongoDependencyRecordsTest {

	static final String OWNER = "owner-sub";

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	static final Map<String, Long> SAVED = Map.of("trackVersions", 5L, "trackUses", 4L);

	@Autowired
	MongoTrackStore tracks;

	@Autowired
	MongoTrackUseStore uses;

	@Autowired
	MongoWeighInStore weighIns;

	@Autowired
	List<Records> stores;

	@Autowired
	ReactiveMongoTemplate mongo;

	DependencyService service;

	EraseService erases;

	@BeforeEach
	void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.flatMap(this.mongo::dropCollection)
			.blockLast();
		this.service = new DependencyService(this.tracks, this.uses, () -> Mono.just(ZoneId.of("Europe/Berlin")),
				Clock.fixed(NOW, ZoneOffset.UTC));
		this.erases = new EraseService(this.stores, List.of(), new MongoEraseLedger(this.mongo),
				new MongoErasedRecords(this.mongo), new MarkerBackupEraser(""),
				Clock.fixed(NOW.plusSeconds(60), ZoneOffset.UTC), Duration.ofSeconds(20));
		create("t", "Cigarettes");
		this.service.end("t", "t-2", OWNER).block();
		this.service.resume("t", "t-3", OWNER).block();
		create("old", "Old");
		use("t", "u-1", null, null);
		use("t", "u-2", "u-1", null);
		use("t", "u-3", null, null);
		use("old", "o-1", null, null);
		this.service.remove("old", "old-2", OWNER).block();
		this.weighIns.add(new WeighIn("w-1", null, LocalDate.of(2026, 12, 30), 80.0, null, false, NOW, OWNER, NOW))
			.block();
	}

	private void create(String id, String name) {
		this.service
			.create(id, id + "-1", new TrackDraft("stop", name, null, NOW.minusSeconds(864_000), null, null, null), OWNER)
			.block();
	}

	private void use(String track, String id, String about, Boolean removed) {
		this.service.use(track, new UseDraft(id, about, about, 0L, NOW.minusSeconds(3600), null, removed), OWNER).block();
	}

	private Map<String, List<Document>> live() {
		return this.stores.stream()
			.flatMap(store -> store.kinds().stream())
			.collect(Collectors.toMap(Records.Kind::name,
					kind -> this.mongo.findAll(Document.class, kind.collection())
						.sort((one, other) -> one.getString("_id").compareTo(other.getString("_id")))
						.collectList()
						.block()));
	}

	@Test
	void anEraseEmptiesDependencyAloneAndItsUndoBringsItBack() {
		Map<String, List<Document>> before = live();
		Tracks shown = this.service.tracks().block();
		assertThat(shown.tracks()).hasSize(1);

		Erased erased = this.erases.erase(Part.dependency, OWNER).block();

		assertThat(erased.counts()).isEqualTo(SAVED);
		assertThat(live()).allSatisfy((kind, left) -> assertThat(left).as(kind)
			.hasSize(kind.equals("weighIns") ? 1 : 0));
		assertThat(this.service.tracks().block().tracks()).isEmpty();
		assertThatThrownBy(() -> use("t", "u-9", null, null)).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo(Refused.GONE));

		assertThat(this.erases.undo(erased.erase().id()).block()).isEqualTo(EraseUseCase.Progress.done);
		assertThat(live()).isEqualTo(before);
		assertThat(this.service.tracks().block()).isEqualTo(shown);
	}

	@Test
	void whatWasAddedSinceAnEraseIsCountedAndNeverNamed() {
		this.erases.erase(Part.dependency, OWNER).block();
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.NOTHING);

		create("new", "Cigarettes");
		use("new", "n-1", null, null);
		use("new", "n-2", "n-1", null);
		use("new", "n-3", null, null);
		use("new", "n-4", "n-3", true);
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.ofPrivateEntries(2));

		this.service.remove("new", "new-2", OWNER).block();
		assertThat(this.erases.open().single().block().added()).isEqualTo(Live.NOTHING);
	}

	@Test
	void theExportHoldsEveryRecordRemovedOnesToo() throws IOException {
		ByteArrayOutputStream out = new ByteArrayOutputStream();
		JsonMapper json = JsonMapper.builder().build();
		new DataService(this.stores, json).export(out);

		Map<String, Long> exported = new TreeMap<>();
		try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
			for (ZipEntry entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
				String text = new String(zip.readAllBytes());
				exported.put(entry.getName().replace(".json", ""), (long) json.readTree(text).size());
				if (entry.getName().equals("trackVersions.json")) {
					assertThat(text).contains("\"old-2\"", "\"removal\"", "\"resume\"", "\"Cigarettes\"", "\"typed\"");
				}
			}
		}
		assertThat(exported).containsAllEntriesOf(SAVED).containsEntry("weighIns", 1L);
	}

}
