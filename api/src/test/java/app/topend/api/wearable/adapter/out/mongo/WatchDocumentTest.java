package app.topend.api.wearable.adapter.out.mongo;

import java.io.IOException;
import java.lang.reflect.RecordComponent;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.wearable.adapter.out.mongo.MongoActivityStore.ActivityDocument;
import app.topend.api.wearable.adapter.out.mongo.MongoWatchDayStore.DayDocument;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.WatchDay;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;
import org.springframework.data.mongodb.core.convert.MongoCustomConversions;
import org.springframework.data.mongodb.core.convert.NoOpDbRefResolver;
import org.springframework.data.mongodb.core.mapping.MongoMappingContext;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/wearable.dbml, without a database. */
class WatchDocumentTest {

	static final Instant NOW = Instant.parse("2026-12-28T06:00:00Z");

	static final LocalDate DAY = LocalDate.of(2026, 12, 27);

	private final MappingMongoConverter converter = converter();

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

	private Document written(Object record) {
		Document document = new Document();
		this.converter.write(record, document);
		return document;
	}

	@Test
	void aDayReadsBackAsItWasSavedWithItsDateAsTheKey() {
		SavedDay whole = new SavedDay(new WatchDay(DAY, new Night(NOW.minusSeconds(60), NOW, 1, 0, 0, 0, 0, 80), 10,
				new Hrv(48, 40, 60, "A_NEW_WORD"), new BodyBattery(null, 85), 52), true, true, NOW, true);

		for (SavedDay day : List.of(whole, new SavedDay(WatchDay.empty(DAY), false, false, NOW, false))) {
			Document document = written(DayDocument.of(day));
			assertThat(document).containsEntry("_id", "2026-12-27").containsEntry("source", "garmin");
			assertThat(this.converter.read(DayDocument.class, document).saved()).isEqualTo(day);
		}
	}

	@Test
	void theMarkOfAnAskedNightIsLeftOutOfOlderDocumentsAndOfTheExport() {
		SavedDay day = new SavedDay(WatchDay.empty(DAY), true, true, NOW, false);
		Document older = written(DayDocument.of(day));
		assertThat(older).doesNotContainKey("batteryAsked");
		assertThat(this.converter.read(DayDocument.class, older).saved()).isEqualTo(day);

		DayDocument asked = DayDocument.of(day.withBattery(null, true));
		assertThat(written(asked)).containsEntry("batteryAsked", true);
		assertThat(JsonMapper.builder().build().valueToTree(asked).propertyNames()).contains("savedAt", "complete")
			.doesNotContain("batteryAsked");
	}

	@Test
	void anActivityKeepsItsLocalStartWhateverTheZoneOfTheServer() {
		Activity ride = new Activity("23614477001", "cycling", NOW, LocalDateTime.of(2026, 3, 29, 2, 30), 60L, 1.5, 4,
				null, null, null, null, null, null, null);
		Document document = written(ActivityDocument.of(new SavedActivity(ride, NOW)));

		assertThat(document).containsEntry("_id", "23614477001")
			.containsEntry("day", "2026-03-29")
			.containsEntry("localStart", "2026-03-29T02:30")
			.containsEntry("source", "garmin")
			.doesNotContainKey("load");
		assertThat(this.converter.read(ActivityDocument.class, document))
			.isEqualTo(ActivityDocument.of(new SavedActivity(ride, NOW)));
	}

	@Test
	void theStateReadsEveryFieldAndNotTheKey() {
		Document document = new Document("_id", "garmin").append("key", "secret-key")
			.append("lastDay", "2027-12-01")
			.append("firstDay", "2026-01-01")
			.append("stoppedBy", "restore")
			.append("trouble", "part")
			.append("missing", List.of("hrv"))
			.append("againAt", java.util.Date.from(NOW));

		SyncState state = MongoSyncStateStore.state(document);

		assertThat(state.connected()).isTrue();
		assertThat(state.stoppedBy()).isEqualTo(SyncState.StoppedBy.restore);
		assertThat(state.againAt()).isEqualTo(NOW);
		assertThat(state.toString()).doesNotContain("secret-key");
		assertThat(MongoSyncStateStore.state(new Document("_id", "garmin"))).isEqualTo(SyncState.NEVER_CONNECTED);
	}

	@Test
	void theDataModelHasEveryFieldTheStoresWrite() throws IOException {
		String model = Files.readString(Path.of("../docs/dbml/wearable.dbml"));

		assertThat(columns(model, "wearable_days")).isEqualTo(fields(DayDocument.class));
		assertThat(columns(model, "night")).isEqualTo(fields(Night.class));
		assertThat(columns(model, "hrv")).isEqualTo(fields(Hrv.class));
		assertThat(columns(model, "body_battery")).isEqualTo(fields(BodyBattery.class));
		assertThat(columns(model, "wearable_activities")).isEqualTo(fields(ActivityDocument.class));
		assertThat(columns(model, "wearable_sync")).isEqualTo(
				Stream.concat(fields(SyncState.class).stream().filter(field -> !field.equals("connected")),
						Stream.of("id", "key"))
					.collect(Collectors.toSet()));
	}

	private static Set<String> fields(Class<? extends Record> type) {
		return Arrays.stream(type.getRecordComponents())
			.map(RecordComponent::getName)
			.map(name -> name.replaceAll("([A-Z])", "_$1").toLowerCase())
			.collect(Collectors.toSet());
	}

	private static Set<String> columns(String model, String table) {
		Matcher body = Pattern.compile("(?ms)^Table " + table + " \\{\n(.*?)^\\}").matcher(model);
		assertThat(body.find()).as(table).isTrue();
		return body.group(1).lines().map(line -> line.strip().split(" ")[0]).collect(Collectors.toSet());
	}

}
