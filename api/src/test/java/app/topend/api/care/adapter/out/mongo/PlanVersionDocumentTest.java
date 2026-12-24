package app.topend.api.care.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanVersion;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/care.dbml, without a database. */
class PlanVersionDocumentTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	static final PlanVersion FIRST = Plan.first(new PlanDraft(TODAY, "routine", "Skin care", null, "Slowly", null, null,
			"every", null, 3.0, List.of(new PlanDraft.SlotDraft("morning", "07:30"), new PlanDraft.SlotDraft("bedtime", "")),
			TODAY.plusDays(9), List.of(new PlanVersion.Step("s1", "Cleanse")))
		.version(stamp("v1")));

	private static PlanVersion.Stamp stamp(String id) {
		return new PlanVersion.Stamp(id, "p", TODAY, "owner-sub", Instant.parse("2026-12-23T12:20:00Z"));
	}

	private static Document written(PlanVersion version) {
		Document document = new Document();
		converter().write(version, document);
		return document;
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

	@Test
	void everyKindOfRecordReadsBackAsItWasSaved() {
		Plan plan = new Plan("p", List.of(FIRST));

		for (PlanVersion version : List.of(FIRST, plan.stop(TODAY.plusDays(2), stamp("v2")),
				plan.removal(stamp("v3")))) {
			assertThat(converter().read(PlanVersion.class, written(version))).isEqualTo(version);
		}
	}

	@Test
	void theDeviceIdIsTheKeyAndARemovalHoldsNoField() {
		assertThat(written(FIRST)).containsEntry("_id", "v1").containsEntry("planId", "p").containsKey("from");

		assertThat(written(new Plan("p", List.of(FIRST)).removal(stamp("v3")))).containsEntry("action", "removal")
			.doesNotContainKeys("from", "name", "kind", "schedule", "note");
	}

}
