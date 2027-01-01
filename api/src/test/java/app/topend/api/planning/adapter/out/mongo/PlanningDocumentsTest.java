package app.topend.api.planning.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.planning.World;
import app.topend.api.planning.adapter.out.mongo.MongoTrainingPlanStore.PlanDocument;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.domain.Made;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlanRequest;
import app.topend.api.planning.domain.PlanRequest.End;
import app.topend.api.planning.domain.RuleOrder;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.RuleVersion.Action;
import app.topend.api.planning.domain.TrainingPlanVersion;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import tools.jackson.databind.json.JsonMapper;

import static app.topend.api.planning.World.FRI;
import static app.topend.api.planning.World.MON;
import static app.topend.api.planning.World.day;
import static app.topend.api.planning.World.days;
import static app.topend.api.planning.World.session;
import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/planning.dbml and the exported one, without a database. */
class PlanningDocumentsTest {

	static final Instant NOW = Instant.parse("2027-01-04T08:00:00Z");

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

	private static List<TrainingPlanVersion> versions() {
		World world = new World(null, null, null, null);
		world.rule("nights", World.NO_NIGHTS);
		world.propose("week", PlanKind.week, days(MON, "HRERERR"));
		world.save("week", "week-2", "confirm", List.of(day(FRI, session("21:30", "Run", 40, "easy"))), "nights")
			.block();
		return world.plans.plans().block().saved();
	}

	@Test
	void everyRecordReadsBackAsItWasSaved() {
		for (Object record : List.of(
				new RuleVersion("a-1", "a", null, Action.version, World.NO_NIGHTS.form(), World.OWNER, NOW),
				new RuleVersion("b-1", "b", null, Action.version,
						new RuleDraft("rest", 2, List.of("SUNDAY"), null, null, null, null).form(), World.OWNER, NOW),
				new RuleVersion("a-2", "a", "a-1", Action.removal, null, World.OWNER, NOW),
				new RuleOrder(RuleOrder.RULES, List.of("a"), World.OWNER, NOW),
				new PlanRequest("q", PlanKind.week, MON, MON.plusDays(6), MON, "Europe/Berlin", NOW, End.rule, "a", null,
						new Made("claude-sonnet-5-6", 90, 9000, 4), World.OWNER, NOW))) {
			assertThat(converter().read(record.getClass(), written(record))).isEqualTo(record);
		}
		for (TrainingPlanVersion version : versions()) {
			assertThat(converter().read(PlanDocument.class, written(PlanDocument.of(version))).version())
				.isEqualTo(version);
		}
	}

	@Test
	void datesAndTimesAreTextAndASessionHoldsNoName() {
		Document confirmed = written(PlanDocument.of(versions().getLast()));

		assertThat(confirmed).containsEntry("_id", "week-2")
			.containsEntry("savedOn", LocalDate.of(2027, 1, 4).toString())
			.containsEntry("source", "typed");
		Document friday = confirmed.getList("days", Document.class).get(4);
		assertThat(friday).containsEntry("date", "2027-01-08");
		assertThat(friday.getList("sessions", Document.class).getFirst()).containsEntry("start", "21:30")
			.containsOnlyKeys("start", "kind", "minutes", "effort", "reason", "aim");
	}

	@Test
	void theExportHoldsTheSavedFieldsAndNoOther() {
		JsonMapper json = JsonMapper.builder().build();

		assertThat(json.valueToTree(PlanDocument.of(versions().getFirst())).propertyNames()).containsExactlyInAnyOrder(
				"id", "planId", "after", "action", "kind", "source", "savedOn", "zone", "days", "rules", "overridden",
				"written", "author", "savedAt");
		assertThat(json
			.valueToTree(new RuleVersion("a-1", "a", null, Action.version, World.NO_NIGHTS.form(), World.OWNER, NOW))
			.propertyNames()).containsExactlyInAnyOrder("id", "ruleId", "after", "action", "form", "author", "savedAt");
	}

}
