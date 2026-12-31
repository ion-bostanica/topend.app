package app.topend.api.dependency.adapter.out.mongo;

import java.time.Instant;
import java.util.List;

import app.topend.api.dependency.domain.Track;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.TrackVersion.Stamp;
import app.topend.api.dependency.domain.Use;
import app.topend.api.dependency.domain.UseDraft;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/dependency.dbml and the exported one, without a database. */
class DependencyDocumentsTest {

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	static final TrackVersion STOP = Track
		.first(new TrackDraft("stop", "Cigarettes", "pieces", NOW.minusSeconds(60), List.of(14.0), null, null), stamp(1));

	static final TrackVersion CUT = Track.first(new TrackDraft("cut", "Alcohol", null, null, null, 6.0, "week"),
			stamp(1));

	static final Use USE = new UseDraft("u", null, null, 1000L, NOW, 2.5, null).use(Track.live(List.of(STOP)),
			List.of(), NOW, "owner-sub");

	private static Stamp stamp(int n) {
		return new Stamp("t-" + n, "t", "owner-sub", NOW.plusSeconds(n));
	}

	private static MappingMongoConverter converter() {
		MongoCustomConversions conversions = MongoCustomConversions.create(config -> {
		});
		MongoMappingContext context = new MongoMappingContext();
		context.setSimpleTypeHolder(conversions.getSimpleTypeHolder());
		MappingMongoConverter converter = new MappingMongoConverter(NoOpDbRefResolver.INSTANCE, context);
		converter.setCustomConversions(conversions);
		converter.afterPropertiesSet();
		return converter;
	}

	private static Document written(Object record) {
		Document document = new Document();
		converter().write(record, document);
		return document;
	}

	@Test
	void everyKindOfRecordReadsBackAsItWasSaved() {
		Track active = Track.live(List.of(STOP));
		TrackVersion end = active.ending(stamp(2));
		Track ended = Track.live(List.of(STOP, end));
		Use removal = new UseDraft("u2", "u", "u", null, null, null, true).use(active, List.of(USE), NOW, "owner-sub");

		for (Object record : List.of(STOP, CUT, end, ended.resuming(stamp(3)), active.removal(stamp(4)), USE, removal)) {
			assertThat(converter().read(record.getClass(), written(record))).isEqualTo(record);
		}
	}

	@Test
	void theDeviceIdIsTheKeyAndAnEndHoldsNoField() {
		assertThat(written(STOP)).containsEntry("_id", "t-1").containsEntry("trackId", "t").containsKey("from");
		assertThat(written(USE)).containsEntry("_id", "u").containsEntry("trackId", "t").containsEntry("entryId", "u");
		assertThat(written(Track.live(List.of(STOP)).ending(stamp(2)))).containsEntry("action", "end")
			.doesNotContainKeys("kind", "name", "unit", "from", "own", "max", "per");
	}

	@Test
	void theExportHoldsTheSavedFieldsAndNoOther() {
		JsonMapper json = JsonMapper.builder().build();

		assertThat(json.valueToTree(STOP).propertyNames()).containsExactlyInAnyOrder("id", "trackId", "action", "kind",
				"name", "unit", "from", "own", "max", "per", "author", "savedAt");
		assertThat(json.valueToTree(USE).propertyNames()).containsExactlyInAnyOrder("id", "after", "entryId", "trackId",
				"at", "amount", "removed", "madeAt", "author", "savedAt");
	}

}
