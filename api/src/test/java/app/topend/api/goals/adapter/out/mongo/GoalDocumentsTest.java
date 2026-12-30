package app.topend.api.goals.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.EntryDraft.Arrival;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Version.Reason;
import app.topend.api.goals.domain.Version.Stamp;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/goals.dbml and the exported one, without a database. */
class GoalDocumentsTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	static final Arrival ARRIVAL = new Arrival(TODAY, NOW, "owner-sub");

	static final GoalVersion BENCH = SavedGoal.first(new GoalDraft("typed", null, null, null, "kg", "Bench press",
			"reach", 80.0, 95.0, TODAY.plusDays(90), null), stamp("g-1", "g"));

	static final HabitVersion YOGA = SavedHabit.first(new HabitDraft("training", "yoga", "sessions", null, null, null,
			"week", "least", 3.0, null), stamp("y-1", "y"));

	static final HabitVersion READ = SavedHabit.first(
			new HabitDraft("tick", null, null, null, "Read", null, null, null, null, 5.0), stamp("r-1", "r"));

	private static Stamp stamp(String id, String of) {
		return new Stamp(id, of, TODAY, "owner-sub", NOW);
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
		SavedGoal goal = SavedGoal.live(List.of(BENCH));
		SavedHabit yoga = SavedHabit.live(List.of(YOGA));
		EntryDraft entry = new EntryDraft("e", null, null, TODAY, 82.5, 45.0, true, null, 1000L);

		for (Object record : List.of(BENCH, goal.ending(Reason.finished, stamp("g-2", "g")),
				goal.removal(stamp("g-3", "g")), YOGA, READ, yoga.ending(Reason.stopped, stamp("y-2", "y")),
				yoga.removal(stamp("y-3", "y")), entry.number(goal, List.of(), ARRIVAL),
				entry.session(yoga, List.of(), ARRIVAL),
				entry.tick(SavedHabit.live(List.of(READ)), List.of(), ARRIVAL),
				new ListOrder(ListOrder.GOALS, List.of("g"), "owner-sub", NOW))) {
			assertThat(converter().read(record.getClass(), written(record))).isEqualTo(record);
		}
	}

	@Test
	void theDeviceIdIsTheKeyAndARemovalHoldsNoField() {
		assertThat(written(BENCH)).containsEntry("_id", "g-1").containsEntry("goalId", "g").containsKey("target");
		assertThat(written(YOGA)).containsEntry("_id", "y-1").containsEntry("habitId", "y");
		assertThat(written(SavedGoal.live(List.of(BENCH)).removal(stamp("g-2", "g"))))
			.containsEntry("action", "removal")
			.doesNotContainKeys("measured", "name", "from", "target", "end", "reason");
	}

	@Test
	void theExportHoldsTheSavedFieldsAndNoOther() {
		JsonMapper json = JsonMapper.builder().build();

		assertThat(json.valueToTree(BENCH).propertyNames()).containsExactlyInAnyOrder("id", "goalId", "action",
				"measured", "name", "type", "from", "start", "target", "end", "margin", "reason", "savedOn", "author",
				"savedAt");
		assertThat(json.valueToTree(BENCH).get("measured").propertyNames()).containsExactlyInAnyOrder("measure",
				"kind", "plan", "unit");
	}

}
