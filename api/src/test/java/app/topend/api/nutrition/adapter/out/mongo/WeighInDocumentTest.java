package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.nutrition.domain.weight.WeighIn;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/targets.dbml, without a database. */
class WeighInDocumentTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final Instant NOW = Instant.parse("2026-12-30T12:20:00Z");

	@Test
	void everyKindOfRecordReadsBackAsItWasSaved() {
		MongoCustomConversions conversions = MongoCustomConversions.create(config -> {
		});
		MongoMappingContext context = new MongoMappingContext();
		context.setSimpleTypeHolder(conversions.getSimpleTypeHolder());
		MappingMongoConverter converter = new MappingMongoConverter(NoOpDbRefResolver.INSTANCE, context);
		converter.setCustomConversions(conversions);
		converter.afterPropertiesSet();

		for (WeighIn weighIn : List.of(new WeighIn("w-1", null, TODAY, 80.5, null, false, NOW, "owner-sub", NOW),
				new WeighIn("w-2", "w-1", TODAY, 80.5, TODAY.minusDays(1), false, NOW, "owner-sub", NOW),
				new WeighIn("w-3", "w-2", TODAY, null, null, true, NOW, "owner-sub", NOW))) {
			Document written = new Document();
			converter.write(weighIn, written);

			assertThat(written).containsEntry("_id", weighIn.id()).containsKeys("date", "removed", "savedAt");
			assertThat(converter.read(WeighIn.class, written)).isEqualTo(weighIn);
		}
	}

}
