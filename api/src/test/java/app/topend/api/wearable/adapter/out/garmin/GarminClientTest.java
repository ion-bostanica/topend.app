package app.topend.api.wearable.adapter.out.garmin;

import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.stream.LongStream;

import app.topend.api.wearable.adapter.out.garmin.FakeGarmin.Request;
import app.topend.api.wearable.adapter.out.garmin.FakeGarmin.Response;
import app.topend.api.wearable.application.port.out.WatchSource.Accepted;
import app.topend.api.wearable.application.port.out.WatchSource.Answer;
import app.topend.api.wearable.application.port.out.WatchSource.Gap;
import app.topend.api.wearable.application.port.out.WatchSource.Levels;
import app.topend.api.wearable.application.port.out.WatchSource.Limited;
import app.topend.api.wearable.application.port.out.WatchSource.Read;
import app.topend.api.wearable.application.port.out.WatchSource.Refused;
import app.topend.api.wearable.application.port.out.WatchSource.Unreachable;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import app.topend.api.wearable.domain.WatchReading;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Against {@link FakeGarmin} only. */
@ExtendWith(OutputCaptureExtension.class)
class GarminClientTest {

	private static final Instant NOW = Instant.parse("2026-12-28T09:00:00Z");

	private static final LocalDate TODAY = LocalDate.parse("2026-12-28");

	private static final LocalDate YESTERDAY = TODAY.minusDays(1);

	private static final WatchKey KEY = new WatchKey(FakeGarmin.KEY);

	private final FakeGarmin garmin = new FakeGarmin();

	private final GarminClient client = client(this.garmin.url());

	@AfterEach
	void stop() {
		this.garmin.close();
	}

	@Test
	void aWholeAnswerFor31DaysBecomesDaysWithEveryMeasure() {
		LocalDate from = TODAY.minusDays(30);

		WatchReading reading = read(from, TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days()).extracting(WatchDay::date)
			.containsExactlyElementsOf(from.datesUntil(TODAY.plusDays(1)).toList());
		assertThat(reading.days()).allSatisfy(day -> {
			LocalDate date = day.date();
			assertThat(day).isEqualTo(new WatchDay(date,
					new Night(Instant.parse(date.minusDays(1) + "T22:30:00Z"), Instant.parse(date + "T06:10:00Z"), 81,
							254, 91, 19, 15, 82),
					20, new Hrv(52, 45, 61, "BALANCED"), new BodyBattery(20, 75), 48));
			Night night = day.night();
			assertThat(night.deepMin() + night.lightMin() + night.remMin() + night.awakeMin() + night.unmeasuredMin())
				.isEqualTo(460);
		});
		assertThat(reading.daysWithWatchData()).hasSize(31);
		assertThat(reading.activities()).hasSize(31)
			.contains(new Activity(String.valueOf(TODAY.toEpochDay()), "running", Instant.parse("2026-12-28T17:00:00Z"),
					LocalDateTime.parse("2026-12-28T18:00:00"), 2711L, 8012.5, 612, 58, 148, 171, 131.4, 3.4, 0.6,
					"TEMPO"));
	}

	@Test
	void noRequestAsksForMoreThan31DaysAndTheEveningBeforeIsReadToo() {
		read(TODAY.minusDays(30), TODAY);

		assertThat(this.garmin.requests()).filteredOn(request -> request.kind() != null)
			.allSatisfy(request -> assertThat(request.from().plusDays(30)).isAfterOrEqualTo(request.to()));
		assertThat(this.garmin.requests(WatchKind.bodyBattery)).extracting(Request::from)
			.containsExactly(TODAY.minusDays(31), TODAY.minusDays(30));
		assertThatThrownBy(() -> this.client.read(KEY, TODAY.minusDays(31), TODAY, TODAY).block())
			.isInstanceOf(IllegalArgumentException.class);
	}

	@Test
	void aNightOverAClockChangeKeepsItsRealLength() {
		LocalDate day = LocalDate.parse("2026-10-25");
		this.garmin.answer(WatchKind.sleep, request -> Response.ok("""
				[{"calendarDate":"2026-10-25","sleepStartTimestampGMT":%d,"sleepEndTimestampGMT":%d,
				"deepSleepSeconds":7200,"lightSleepSeconds":18000,"remSleepSeconds":7200,"awakeSleepSeconds":0}]"""
			.formatted(Instant.parse("2026-10-24T21:00:00Z").toEpochMilli(),
					Instant.parse("2026-10-25T06:00:00Z").toEpochMilli())));

		Night night = read(day, day).days().getFirst().night();

		assertThat(Duration.between(night.start(), night.end())).isEqualTo(Duration.ofHours(9));
		assertThat(night.deepMin() + night.lightMin() + night.remMin() + night.awakeMin()).isEqualTo(540);
		assertThat(night.unmeasuredMin()).isNull();
		assertThat(night.score()).isNull();
	}

	@Test
	void aNapIsKeptAlsoWithoutANightAndAnEmptyRowIsNoNight() {
		this.garmin.answer(WatchKind.sleep, request -> Response.ok("""
				[{"calendarDate":"2026-12-27","napTimeSeconds":2700,"sleepStartTimestampGMT":null},
				{"calendarDate":"2026-12-28","napTimeSeconds":0,"deepSleepSeconds":null}]"""));

		List<WatchDay> days = read(TODAY.minusDays(1), TODAY).days();

		assertThat(days).extracting(WatchDay::night).containsOnlyNulls();
		assertThat(days).extracting(WatchDay::napMin).containsExactly(45, null);
		assertThat(days).extracting(WatchDay::bodyBattery).containsOnlyNulls();
	}

	private static final String NO_NIGHT = """
			{"calendarDate":null,"sleepStartTimestampGMT":null,"sleepEndTimestampGMT":null,"deepSleepSeconds":null,
			"lightSleepSeconds":null,"remSleepSeconds":null,"awakeSleepSeconds":null,"unmeasurableSleepSeconds":null,
			"napTimeSeconds":null,"sleepScores":null}""";

	private static final String NO_SUMMARY = """
			{"calendarDate":null,"includesWellnessData":null,"heartRate":{"minValue":null,"restingValue":null}}""";

	@Test
	void aDayWithoutSleepIsPassedOverAndTheNightsAroundItAreRead() {
		this.garmin.answer(WatchKind.sleep, request -> Response.ok("[" + FakeGarmin.sleep(TODAY.minusDays(2)) + ","
				+ NO_NIGHT + "," + FakeGarmin.sleep(TODAY) + "]"));

		WatchReading reading = read(TODAY.minusDays(2), TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days()).filteredOn(day -> day.night() != null)
			.extracting(WatchDay::date)
			.containsExactly(TODAY.minusDays(2), TODAY);
		assertThat(reading.days()).extracting(WatchDay::bodyBattery)
			.containsExactly(new BodyBattery(20, 75), null, new BodyBattery(20, 75));
	}

	@Test
	void aDayWithoutASummaryIsPassedOverAndTheDaysAroundItAreRead() {
		this.garmin.answer(WatchKind.restingHeartRate,
				request -> Response.ok("[" + FakeGarmin.summary(TODAY.minusDays(2)) + "," + NO_SUMMARY + ","
						+ FakeGarmin.summary(TODAY) + "]"));

		WatchReading reading = read(TODAY.minusDays(2), TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days()).extracting(WatchDay::restingHeartRate).containsExactly(48, null, 48);
		assertThat(reading.daysWithWatchData()).containsExactlyInAnyOrder(TODAY.minusDays(2), TODAY);
	}

	@Test
	void onlyDaysWithoutDataAreNoFailure() {
		this.garmin.answer(WatchKind.sleep, request -> Response.ok("[" + NO_NIGHT + "," + NO_NIGHT + ",{}]"));
		this.garmin.answer(WatchKind.restingHeartRate,
				request -> Response.ok("[" + NO_SUMMARY + "," + NO_SUMMARY + ",{}]"));

		WatchReading reading = read(TODAY.minusDays(1), TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days()).hasSize(2).allSatisfy(day -> {
			assertThat(day.night()).isNull();
			assertThat(day.napMin()).isNull();
			assertThat(day.bodyBattery()).isNull();
			assertThat(day.restingHeartRate()).isNull();
			assertThat(day.hrv()).isNotNull();
		});
		assertThat(reading.daysWithWatchData()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = { "sleep|{\"calendarDate\":null,\"sleepStartTimestampGMT\":1798410600000}|calendarDate",
			"sleep|{\"sleepEndTimestampGMT\":1798438200000}|calendarDate",
			"sleep|{\"calendarDate\":null,\"remSleepSeconds\":4321}|calendarDate",
			"sleep|{\"calendarDate\":null,\"napTimeSeconds\":4321}|calendarDate",
			"sleep|{\"calendarDate\":null,\"sleepScores\":{\"overall\":{\"value\":4321}}}|calendarDate",
			"sleep|{\"calendarDate\":\"Oldtown\"}|calendarDate",
			"sleep|{\"calendarDate\":\"2026-12-28\",\"sleepEndTimestampGMT\":\"Oldtown\"}|sleepEndTimestampGMT",
			"sleep|{\"calendarDate\":\"2026-12-28\",\"deepSleepSeconds\":4321}|sleepStartTimestampGMT",
			"sleep|{\"calendarDate\":\"2026-12-28\",\"napTimeSeconds\":43210000000000}|napTimeSeconds",
			"sleep|{\"calendarDate\":\"2026-12-28\",\"sleepScores\":{\"overall\":{\"value\":43210000000000}}}|sleepScores.overall.value",
			"hrv|{\"lastNightAvg\":4321}|calendarDate",
			"bodyBattery|{\"bodyBatteryValuesArray\":[[4321,4321]]}|bodyBatteryValueDescriptorDTOList (descriptors missing, no date, 2 columns: number, number)",
			"bodyBattery|{\"bodyBatteryValuesArray\":4321}|bodyBatteryValuesArray",
			"restingHeartRate|{\"calendarDate\":null,\"heartRate\":{\"restingValue\":4321}}|calendarDate",
			"restingHeartRate|{\"includesWellnessData\":true}|calendarDate",
			"activities|{\"activityId\":4321,\"startTimeGMT\":\"2026-12-28 06:00:00\"}|startTimeLocal" })
	void aShapeThatDoesNotFitIsAFailureAndTheLogNamesTheFieldOnly(WatchKind kind, String row, String field,
			CapturedOutput output) {
		this.garmin.answer(kind, request -> Response.ok("[" + row + "]"));

		assertThat(read(TODAY, TODAY).failed()).contains(kind);
		assertThat(output.toString().lines().filter(line -> line.contains("unexpected shape"))).singleElement()
			.satisfies(line -> assertThat(line).endsWith("Garmin: " + kind + " came in an unexpected shape: " + field));
		assertThat(output).doesNotContain("4321", "Oldtown");
	}

	@Test
	void minutesOfSleepWithoutATimeAreAFailureAndNotANightThatIsMissing() {
		this.garmin.answer(WatchKind.sleep,
				request -> Response.ok("[{\"calendarDate\":\"2026-12-28\",\"deepSleepSeconds\":4800}]"));

		assertThat(read(TODAY, TODAY).failed()).containsExactlyInAnyOrder(WatchKind.sleep, WatchKind.bodyBattery);
	}

	@Test
	void heartRateVariabilityWith204IsNoData() {
		this.garmin.answer(WatchKind.hrv, request -> new Response(204, "", null));

		WatchReading reading = read(TODAY, TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days().getFirst().hrv()).isNull();
	}

	@Test
	void heartRateVariabilityWithoutABaselineAndWithAnUnknownStatus() {
		this.garmin.answer(WatchKind.hrv, request -> Response.ok("""
				{"hrvSummaries":[{"calendarDate":"2026-12-28","lastNightAvg":49,"status":"SOMETHING_NEW"}]}"""));

		assertThat(read(TODAY, TODAY).days().getFirst().hrv()).isEqualTo(new Hrv(49, null, null, "SOMETHING_NEW"));
	}

	@Test
	void bodyBatteryIsReadWithItsDescriptorsInAnyOrder() {
		this.garmin.answer(WatchKind.bodyBattery, request -> Response.ok("""
				[{"date":"2026-12-28","bodyBatteryValueDescriptorDTOList":[
				{"bodyBatteryValueDescriptorIndex":2,"bodyBatteryValueDescriptorKey":"timestamp"},
				{"bodyBatteryValueDescriptorIndex":1,"bodyBatteryValueDescriptorKey":"bodyBatteryLevel"},
				{"bodyBatteryValueDescriptorIndex":0,"bodyBatteryValueDescriptorKey":"bodyBatteryStatus"}],
				"bodyBatteryValuesArray":[["MEASURED",77,%d],["MEASURED",31,%d]]}]"""
			.formatted(Instant.parse("2026-12-28T06:12:00Z").toEpochMilli(),
					Instant.parse("2026-12-27T21:59:00Z").toEpochMilli())));

		assertThat(read(TODAY, TODAY).days().getFirst().bodyBattery()).isEqualTo(new BodyBattery(null, 77));
	}

	@Test
	void anEmptyListOfBodyBatteryIsNoData() {
		this.garmin.answer(WatchKind.bodyBattery,
				request -> Response.ok("[{\"date\":\"2026-12-28\",\"bodyBatteryValuesArray\":[]}]"));

		assertThat(read(TODAY, TODAY)).satisfies(reading -> {
			assertThat(reading.failed()).isEmpty();
			assertThat(reading.days().getFirst().bodyBattery()).isNull();
		});
	}

	/** Bedtime and waking of the night to 28 December, and ten minutes after waking. */
	private static final String BEDTIME = String.valueOf(Instant.parse("2026-12-27T22:30:00Z").toEpochMilli());

	private static final String WAKING = String.valueOf(Instant.parse("2026-12-28T06:10:00Z").toEpochMilli());

	private static final String LATER = String.valueOf(Instant.parse("2026-12-28T06:20:00Z").toEpochMilli());

	private static final String NO_INDEX = """
			[{"bodyBatteryValueDescriptorKey":"timestamp"},
			{"bodyBatteryValueDescriptorIndex":null,"bodyBatteryValueDescriptorKey":"bodyBatteryLevel"}]""";

	/** @param descriptors null leaves the list out */
	private static String report(String descriptors, String rows) {
		return "{\"date\":\"2026-12-28\","
				+ (descriptors == null ? "" : "\"bodyBatteryValueDescriptorDTOList\":" + descriptors + ",")
				+ "\"bodyBatteryValuesArray\":" + rows + "}";
	}

	private WatchReading readBattery(String... reports) {
		this.garmin.answer(WatchKind.bodyBattery, request -> Response.ok(FakeGarmin.list(List.of(reports), each -> each)));
		return read(TODAY, TODAY);
	}

	private static List<String> unusableDescriptors() {
		return Arrays.asList(null, "null", "[]", NO_INDEX,
				"[{\"bodyBatteryValueDescriptorIndex\":0,\"bodyBatteryValueDescriptorKey\":\"timestamp\"}]");
	}

	@ParameterizedTest
	@MethodSource("unusableDescriptors")
	void bodyBatteryWithoutUsableDescriptorsIsReadFromItsTwoColumns(String descriptors) {
		WatchReading reading = readBattery(report(descriptors, "[[%s,23],null,[],[null,null],[%s,null],[%s,81]]"
			.formatted(BEDTIME, WAKING, LATER)));

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days().getFirst().bodyBattery()).isEqualTo(new BodyBattery(23, 81));
	}

	@ParameterizedTest
	@MethodSource("unusableDescriptors")
	void bodyBatteryWithoutUsableDescriptorsIsReadFromTheFourDocumentedColumns(String descriptors) {
		WatchReading reading = readBattery(
				report(descriptors, """
						[["2026-12-27T22:30:00","MEASURED",23,2.0],[%s,null,null,null],["2026-12-28 06:15:00","NEW",null,2.0],
						[%s,"MEASURED",81,2.0]]""".formatted(WAKING, LATER)));

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days().getFirst().bodyBattery()).isEqualTo(new BodyBattery(23, 81));
	}

	@ParameterizedTest
	@ValueSource(strings = { "[null]", "[[]]", "[[null,null]]", "[null,[],[null,null,null,null]]",
			"[[1798438200000,null]]", "[[null,1798438200000]]", "[[\"2026-12-28T06:10:00\",null,null,null]]" })
	void bodyBatteryWithoutALevelIsNoDataWhateverTheDescriptorsSay(String rows) {
		for (String descriptors : unusableDescriptors()) {
			WatchReading reading = readBattery(report(descriptors, rows));

			assertThat(reading.failed()).as(descriptors).isEmpty();
			assertThat(reading.days().getFirst().bodyBattery()).isNull();
		}
		assertThat(readBattery("{\"bodyBatteryValuesArray\":" + rows + "}").failed()).isEmpty();
	}

	@Test
	void aLevelOutsideItsRangeIsIgnoredWhenTheDescriptorsNameIt() {
		WatchReading reading = readBattery(report("""
				[{"bodyBatteryValueDescriptorIndex":0,"bodyBatteryValueDescriptorKey":"timestamp"},
				{"bodyBatteryValueDescriptorIndex":1,"bodyBatteryValueDescriptorKey":"bodyBatteryLevel"}]""",
				"[[%s,-1],[%s,101],[%s,81]]".formatted(BEDTIME, WAKING, LATER)));

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days().getFirst().bodyBattery()).isEqualTo(new BodyBattery(null, 81));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', nullValues = "-", value = {
			"-|[[43,1798438200000]]|descriptors missing, 2 columns: number, number",
			"-|[[43,null]]|descriptors missing, 2 columns: number, null",
			"null|[[1798438200000,43],[1798438200000,-43]]|descriptors null, 2 columns: number, number",
			"null|[[1798438200000,143]]|descriptors null, 2 columns: number, number",
			"[]|[[1798438200000,43,43]]|descriptors empty, 3 columns: number, number, number",
			"[]|[[1798438200000,43],[1798438200000,\"Oldtown\",43,43]]|descriptors empty, 2 to 4 columns: number, number/text, number, number",
			"[]|[[1798438200000,43,\"Oldtown\",43]]|descriptors empty, 4 columns: number, number, text, number",
			"-|[[1798438200,43]]|descriptors missing, 2 columns: number, number",
			"-|[[1798438200000.43,43]]|descriptors missing, 2 columns: number, number",
			"-|[[43000000000000000000000,43]]|descriptors missing, 2 columns: number, number",
			"-|[[1798178400000,43]]|descriptors missing, 2 columns: number, number",
			"-|[[1798623600000,43]]|descriptors missing, 2 columns: number, number",
			"-|[[\"Oldtown\",43],[null,{\"Oldtown\":43}]]|descriptors missing, 2 columns: null/text, number/other",
			"-|[43,{\"Oldtown\":43}]|descriptors missing, rows that are no list",
			"{\"Oldtown\":43}|[[43,43]]|descriptors other, 2 columns: number, number",
			"[{\"bodyBatteryValueDescriptorIndex\":1,\"bodyBatteryValueDescriptorKey\":\"timestamp\"}]|[[1798438200000,43]]|descriptors: timestamp, 2 columns: number, number",
			"[{\"bodyBatteryValueDescriptorKey\":\"timestamp\"},{\"bodyBatteryValueDescriptorKey\":\"Oldtown 43\"},{}]|[[43,43]]|descriptors: timestamp without index, ? without index, ? without index, 2 columns: number, number" })
	void bodyBatteryThatCannotBePlacedStaysUnreadableAndTheLogDescribesItWithoutAValue(String descriptors, String rows,
			String structure, CapturedOutput output) {
		assertThat(readBattery(report(descriptors, rows)).failed()).containsExactly(WatchKind.bodyBattery);

		String line = output.toString().lines().filter(each -> each.contains("unexpected shape")).findFirst().orElseThrow();
		assertThat(line).endsWith("Garmin: bodyBattery came in an unexpected shape: bodyBatteryValueDescriptorDTOList ("
				+ structure + ")");
		assertThat(line.substring(line.indexOf("Garmin: "))).doesNotContain("43", "1798", "Oldtown");
	}

	@Test
	void aDayWithoutDescriptorsBetweenTwoDaysWithThemLeavesThoseReadable() {
		for (String rows : List.of("[[null,null]]", "[[1798351800000,50]]")) {
			this.garmin.answer(WatchKind.bodyBattery,
					request -> Response.ok(FakeGarmin.list(request.from().datesUntil(request.to().plusDays(1)).toList(),
							day -> day.equals(TODAY.minusDays(1))
									? "{\"date\":\"%s\",\"bodyBatteryValuesArray\":%s}".formatted(day, rows)
									: FakeGarmin.bodyBattery(day))));

			WatchReading reading = read(TODAY.minusDays(2), TODAY);

			assertThat(reading.failed()).isEmpty();
			assertThat(reading.days()).extracting(WatchDay::bodyBattery)
				.containsExactly(new BodyBattery(20, 75),
						new BodyBattery(20, rows.contains("50") ? 50 : null), new BodyBattery(null, 75));
		}
	}

	private Levels levels(Gap... gaps) {
		return this.client.levels(KEY, List.of(gaps)).block();
	}

	private static Gap gap(LocalDate date) {
		return new Gap(date, true, true);
	}

	@Test
	void missingBodyBatteryComesFromTheDayBeforeAndFromTheDayItself(CapturedOutput output) {
		LocalDate last = TODAY.minusDays(20);
		Levels levels = levels(gap(TODAY), new Gap(YESTERDAY, true, false), new Gap(last, false, true));

		assertThat(levels).isEqualTo(new Levels(Map.of(TODAY, new BodyBattery(21, 74), YESTERDAY,
				new BodyBattery(21, null), last, new BodyBattery(null, 74)), Set.of(TODAY, YESTERDAY, last), null));
		assertThat(this.garmin.singleDays()).containsExactly(TODAY, last);
		assertThat(this.garmin.requests(WatchKind.restingHeartRate)).singleElement().satisfies(request -> {
			assertThat(request.from()).isEqualTo(last.minusDays(1));
			assertThat(request.to()).isEqualTo(YESTERDAY);
		});
		assertThat(output.toString().lines().filter(line -> line.contains("single days"))).singleElement()
			.satisfies(line -> assertThat(line)
				.endsWith("Garmin read: 2 single days for Body Battery on waking, 2 with a value"));
	}

	@ParameterizedTest
	@ValueSource(strings = { "", "null", "{}", "[]", "{\"calendarDate\":null,\"bodyBatteryAtWakeTime\":null}",
			"{\"calendarDate\":\"2026-12-28\"}", "{\"bodyBatteryAtWakeTime\":-1}", "{\"bodyBatteryAtWakeTime\":101}",
			"{\"bodyBatteryAtWakeTime\":43210000000000}", "{\"bodyBatteryAtWakeTime\":\"Oldtown\"}" })
	void aSingleDayWithoutAValueIsAnAnswer(String body) {
		this.garmin.answerSingleDay(request -> Response.ok(body));
		assertThat(levels(new Gap(TODAY, false, true))).isEqualTo(new Levels(Map.of(), Set.of(TODAY), null));

		this.garmin.answerSingleDay(request -> new Response(204, "", null));
		assertThat(levels(new Gap(TODAY, false, true))).isEqualTo(new Levels(Map.of(), Set.of(TODAY), null));
	}

	@ParameterizedTest
	@ValueSource(strings = { "{\"calendarDate\":\"2026-12-27\"}", "{\"calendarDate\":\"2026-12-27\",\"bodyBattery\":null}",
			"{\"calendarDate\":\"2026-12-27\",\"bodyBattery\":{\"endOfDayValue\":null,\"latestValue\":43}}",
			"{\"calendarDate\":\"2026-12-27\",\"bodyBattery\":{\"endOfDayValue\":0}}", "null",
			"{\"calendarDate\":null,\"bodyBattery\":null}" })
	void aDayBeforeWithoutAValueIsAnAnswer(String row) {
		this.garmin.answer(WatchKind.restingHeartRate, request -> Response.ok("[" + row + "]"));

		assertThat(levels(new Gap(TODAY, true, false))).isEqualTo(new Levels(Map.of(), Set.of(TODAY), null));
	}

	@ParameterizedTest
	@ValueSource(strings = { "<html>", "4321", "[4321]", "{\"calendarDate\":\"2026-12-20\",\"bodyBatteryAtWakeTime\":43}",
			"{\"calendarDate\":\"Oldtown\",\"bodyBatteryAtWakeTime\":43}" })
	void aSingleDayThatCannotBeReadIsPassedOverAndStaysOpen(String body, CapturedOutput output) {
		this.garmin.answerSingleDay(
				request -> request.from().equals(YESTERDAY) ? Response.ok(body) : this.garmin.usual(request));

		assertThat(levels(gap(TODAY), gap(YESTERDAY), gap(TODAY.minusDays(2)))).satisfies(levels -> {
			assertThat(levels.answered()).containsExactlyInAnyOrder(TODAY, TODAY.minusDays(2));
			assertThat(levels.found()).containsEntry(YESTERDAY, new BodyBattery(21, null)).hasSize(3);
			assertThat(levels.ended()).isNull();
		});
		assertThat(output.toString().lines().filter(line -> line.contains("a single day")).toList()).singleElement()
			.satisfies(line -> assertThat(line.substring(line.indexOf("Garmin: "))).doesNotContain("43", "Oldtown"));
	}

	@Test
	void theDayBeforeThatFailsLeavesItsNightsOpenAndTheSingleDaysAreRead() {
		this.garmin.answer(WatchKind.restingHeartRate, request -> Response.status(500));

		assertThat(levels(gap(TODAY), new Gap(YESTERDAY, false, true)))
			.isEqualTo(new Levels(Map.of(TODAY, new BodyBattery(null, 74), YESTERDAY, new BodyBattery(null, 74)),
					Set.of(YESTERDAY), null));
	}

	@Test
	void tooManyRequestsForSingleDaysKeepWhatWasRead() {
		this.garmin.answerSingleDay(
				request -> request.from().equals(YESTERDAY) ? Response.tooMany("120") : this.garmin.usual(request));

		assertThat(levels(gap(TODAY), gap(YESTERDAY), gap(TODAY.minusDays(2)))).satisfies(levels -> {
			assertThat(levels.ended()).isEqualTo(new Limited(NOW.plusSeconds(120)));
			assertThat(levels.answered()).containsExactly(TODAY);
			assertThat(levels.found()).containsEntry(TODAY, new BodyBattery(21, 74))
				.containsEntry(YESTERDAY, new BodyBattery(21, null));
		});
		assertThat(this.garmin.singleDays()).containsExactly(TODAY, YESTERDAY);
	}

	@ParameterizedTest
	@EnumSource(value = WatchKind.class, names = "activities", mode = EnumSource.Mode.EXCLUDE)
	void aDayThatIsNullLeavesTheOtherDaysReadable(WatchKind kind) {
		this.garmin.answer(kind, request -> {
			String usual = this.garmin.usual(request).body();
			return Response.ok(usual.replaceFirst("\\[", "[null,"));
		});

		assertThat(read(TODAY, TODAY)).satisfies(reading -> {
			assertThat(reading.failed()).isEmpty();
			assertThat(reading.days().getFirst()).isEqualTo(new WatchDay(TODAY,
					new Night(Instant.parse("2026-12-27T22:30:00Z"), Instant.parse("2026-12-28T06:10:00Z"), 81, 254, 91,
							19, 15, 82),
					20, new Hrv(52, 45, 61, "BALANCED"), new BodyBattery(20, 75), 48));
		});
	}

	@Test
	void anActivityThatIsNullIsAFailureAndNotAShortList() {
		this.garmin.answer(WatchKind.activities, request -> Response.ok("[null]"));

		assertThat(read(TODAY, TODAY).failed()).containsExactly(WatchKind.activities);
	}

	@ParameterizedTest
	@ValueSource(strings = { "{\"userName\":\"invented_account\",\"hrvSummaries\":null}",
			"{\"hrvSummaries\":[{\"calendarDate\":null,\"lastNightAvg\":null,\"baseline\":null,\"status\":\"NONE\"}]}" })
	void heartRateVariabilityWithoutItsListOrWithAStatusOnlyIsNoData(String body) {
		this.garmin.answer(WatchKind.hrv, request -> Response.ok(body));

		WatchReading reading = read(TODAY, TODAY);

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days().getFirst().hrv()).isNull();
	}

	@Test
	void activitiesOnTwoPagesAreAllRead() {
		this.garmin.answer(WatchKind.activities, request -> page(request, 130));

		assertThat(read(TODAY, TODAY).activities()).hasSize(130).extracting(Activity::id).doesNotHaveDuplicates();
		assertThat(this.garmin.requests(WatchKind.activities)).extracting(request -> request.query().get("start"))
			.containsExactly("0", "100");
	}

	@Test
	void aPageThatFailsMakesTheKindAFailureAndNotAShortList() {
		this.garmin.answer(WatchKind.activities,
				request -> request.query().get("start").equals("0") ? page(request, 130) : Response.status(500));

		WatchReading reading = read(TODAY, TODAY);

		assertThat(reading.failed()).containsExactly(WatchKind.activities);
		assertThat(reading.activities()).isEmpty();
	}

	@Test
	void theSamePageAgainAndAgainEnds() {
		this.garmin.answer(WatchKind.activities, request -> Response
			.ok(FakeGarmin.list(LongStream.range(0, 100).boxed().toList(), id -> FakeGarmin.activity(id, TODAY))));

		assertThat(read(TODAY, TODAY).failed()).containsExactly(WatchKind.activities);
	}

	@Test
	void anActivityWithoutDistanceHeartRateOrLoad() {
		this.garmin.answer(WatchKind.activities, request -> Response.ok("""
				[{"activityId":21000000001,"activityType":{"typeKey":"strength_training"},
				"startTimeGMT":"2026-12-28 06:00:00","startTimeLocal":"2026-12-28 07:00:00","duration":1800.0,
				"distance":null}]"""));

		assertThat(read(TODAY, TODAY).activities()).containsExactly(new Activity("21000000001", "strength_training",
				Instant.parse("2026-12-28T06:00:00Z"), LocalDateTime.parse("2026-12-28T07:00:00"), 1800L, null, null,
				null, null, null, null, null, null, null));
	}

	@Test
	void aSessionOfSeveralSportsIsAskedForWithoutItsParts() {
		read(TODAY, TODAY);

		assertThat(this.garmin.requests(WatchKind.activities)).singleElement()
			.satisfies(request -> assertThat(request.query()).containsEntry("excludeChildren", "true")
				.containsEntry("limit", "100"));
	}

	@Test
	void namesPositionsAndPhotosAreInNoResultAndInNoLog(CapturedOutput output) {
		everythingLogged(() -> {
			String result = read(TODAY.minusDays(3), TODAY).toString();
			this.garmin.answer(WatchKind.sleep, request -> Response.ok("{\"Invented Owner\": Oldtown"));
			this.garmin.answer(WatchKind.hrv, request -> Response.ok("[{\"calendarDate\":\"Oldtown\",\"status\":\"X\"}]"));
			this.garmin.answer(WatchKind.activities, request -> Response.status(500));

			assertThat(result + read(TODAY, TODAY) + output).contains("Garmin read").doesNotContain(FakeGarmin.PERSONAL);
		});
	}

	@ParameterizedTest
	@ValueSource(ints = { 400, 401, 403 })
	void anExchangeThatIsRefused(int status) {
		this.garmin.exchange(request -> Response.status(status));

		assertThat(this.client.check(KEY).block()).isEqualTo(new Refused());
		assertThat(answer(TODAY, TODAY)).isEqualTo(new Refused());
		assertThat(this.garmin.requests()).hasSize(2).allMatch(request -> request.kind() == null);
	}

	@ParameterizedTest
	@ValueSource(ints = { 500, 502, 503, 504 })
	void aServerErrorOfTheTokenServiceIsAskedAgain(int status) {
		this.garmin.exchange(
				request -> this.garmin.requests(null).size() < 3 ? Response.status(status) : this.garmin.newToken());

		assertThat(this.client.check(KEY).block()).isEqualTo(new Accepted());
		assertThat(this.garmin.requests(null)).hasSize(3);
	}

	@Test
	void theTokenIsAskedForThreeTimesAtMost() {
		this.garmin.exchange(request -> Response.status(504));

		assertThat(this.client.check(KEY).block()).isEqualTo(new Unreachable());
		assertThat(this.garmin.requests(null)).hasSize(3);
	}

	@ParameterizedTest
	@ValueSource(ints = { 400, 401, 403, 404, 429 })
	void aTokenRequestThatIsTurnedDownIsNotSentAgain(int status) {
		this.garmin.exchange(request -> Response.status(status));

		this.client.check(KEY).block();

		assertThat(this.garmin.requests(null)).hasSize(1);
	}

	@Test
	void aRefusalAfterAServerErrorEndsTheAttempts() {
		this.garmin.exchange(request -> Response.status(this.garmin.requests(null).size() < 2 ? 504 : 401));

		assertThat(this.client.check(KEY).block()).isEqualTo(new Refused());
		assertThat(this.garmin.requests(null)).hasSize(2);
	}

	@Test
	void anAcceptedKeyIsCheckedOnceAndItsTokenIsUsed() {
		assertThat(this.client.check(KEY).block()).isEqualTo(new Accepted());
		read(TODAY, TODAY);
		read(TODAY, TODAY);

		assertThat(this.garmin.requests(null)).singleElement()
			.satisfies(request -> assertThat(request.authorization()).isEqualTo("ApiKey " + FakeGarmin.KEY));
	}

	@Test
	void theTokenIsTheTextOfTheAnswerWithoutTheSpaceAroundIt() {
		this.garmin.exchange(request -> Response.ok("\n " + this.garmin.newToken().body() + " \r\n"));

		assertThat(this.client.check(KEY).block()).isEqualTo(new Accepted());
		assertThat(read(TODAY, TODAY).failed()).isEmpty();
		assertThat(this.garmin.requests(null)).hasSize(1);
	}

	@ParameterizedTest
	@ValueSource(strings = { "", " \n", "<html>", "<html><body>Down for maintenance</body></html>",
			"{\"message\":\"later\"}", "\"quoted\"", "two words", "schlüssel" })
	void anAnswerWithoutAUsableTokenIsUnreachableAndLeavesOneLogLine(String body, CapturedOutput output) {
		this.garmin.exchange(request -> Response.ok(body));

		assertThat(this.client.check(KEY).block()).isEqualTo(new Unreachable());
		assertThat(output.toString().lines().filter(line -> line.contains("Garmin"))).singleElement()
			.satisfies(line -> assertThat(line).endsWith("Garmin: no usable token in the answer, status 200"));
	}

	@Test
	void theAcceptHeadersAreThoseOfGarminsOwnClient() {
		read(TODAY, TODAY);

		assertThat(this.garmin.requests(null)).extracting(Request::accept).containsExactly("*/*");
		assertThat(this.garmin.requests()).filteredOn(request -> request.kind() != null)
			.isNotEmpty()
			.extracting(Request::accept)
			.containsOnly("application/json");
	}

	@Test
	void aTokenIsNeverUsedForAnotherKey() {
		read(TODAY, TODAY);

		assertThat(this.client.read(new WatchKey("another-key"), TODAY, TODAY, TODAY).block()).isEqualTo(new Refused());
	}

	@Test
	void aServerErrorATimeOutAndNoConnectionAreUnreachable() throws IOException {
		this.garmin.exchange(request -> Response.status(500));
		assertThat(this.client.check(KEY).block()).isEqualTo(new Unreachable());
		assertThat(answer(TODAY, TODAY)).isEqualTo(new Unreachable());

		this.garmin.exchange(request -> Response.ok("<html>"));
		assertThat(this.client.check(KEY).block()).isEqualTo(new Unreachable());

		this.garmin.exchange(request -> {
			pause();
			return this.garmin.newToken();
		});
		GarminClient impatient = new GarminClient(this.garmin.url(), JsonMapper.shared(), Clock.systemUTC(),
				Duration.ofMillis(200), Duration.ofMillis(200), Duration.ZERO);
		int before = this.garmin.requests(null).size();
		assertThat(impatient.check(KEY).block()).isEqualTo(new Unreachable());
		assertThat(this.garmin.requests(null)).hasSize(before + 3);

		int free;
		try (ServerSocket socket = new ServerSocket(0, 1, InetAddress.getByName("127.0.0.1"))) {
			free = socket.getLocalPort();
		}
		assertThat(client("http://127.0.0.1:" + free).check(KEY).block()).isEqualTo(new Unreachable());
	}

	@Test
	void aDataRequestWith401ExchangesOnceAndGoesOn() {
		read(TODAY, TODAY);
		this.garmin.endToken();

		assertThat(read(TODAY, TODAY).failed()).isEmpty();
		assertThat(this.garmin.requests(null)).hasSize(2);
	}

	@Test
	void aSecond401MakesThatKindAFailure() {
		this.garmin.answer(WatchKind.hrv, request -> Response.status(401));

		WatchReading reading = read(TODAY, TODAY);

		assertThat(reading.failed()).containsExactly(WatchKind.hrv);
		assertThat(reading.days().getFirst().restingHeartRate()).isEqualTo(48);
		assertThat(this.garmin.requests(WatchKind.hrv)).hasSize(2);
	}

	@Test
	void aKeyThatIsRefusedInTheMiddleEndsTheRead() {
		read(TODAY, TODAY);
		this.garmin.endToken();
		this.garmin.exchange(request -> Response.status(401));

		assertThat(answer(TODAY, TODAY)).isEqualTo(new Refused());
	}

	@Test
	void tooManyRequestsNameTheTimeToGoOn() {
		assertLimited("120", NOW.plusSeconds(120));
		assertLimited("Mon, 28 Dec 2026 11:30:00 GMT", Instant.parse("2026-12-28T11:30:00Z"));
		Instant inAnHour = NOW.plus(Duration.ofHours(1));
		assertLimited("Mon, 28 Dec 2026 08:59:00 GMT", inAnHour);
		assertLimited(null, inAnHour);
		assertLimited("soon", inAnHour);
		assertLimited("99999999999999999999", inAnHour);
	}

	private void assertLimited(String retryAfter, Instant until) {
		this.garmin.exchange(request -> Response.tooMany(retryAfter));
		assertThat(this.client.check(KEY).block()).isEqualTo(new Limited(until));

		this.garmin.exchange(request -> this.garmin.newToken());
		AtomicBoolean asked = new AtomicBoolean();
		this.garmin.answer(WatchKind.hrv, request -> Response.tooMany(retryAfter));
		this.garmin.answer(WatchKind.activities, request -> {
			asked.set(true);
			return this.garmin.usual(request);
		});
		assertThat(answer(TODAY, TODAY)).isEqualTo(new Limited(until));
		assertThat(asked).as("a request after 429").isFalse();
	}

	@ParameterizedTest
	@EnumSource(WatchKind.class)
	void anAnswerThatIsNoJsonMakesItsKindAFailure(WatchKind kind) {
		for (String body : List.of("<html>maintenance</html>", "", "7", "{\"message\":\"later\"}", "[1]",
				"{\"hrvSummaries\":7}")) {
			this.garmin.answer(kind, request -> Response.ok(body));

			assertThat(read(TODAY, TODAY).failed()).as(body)
				.contains(kind)
				.hasSize(kind == WatchKind.sleep ? 2 : 1);
		}
	}

	@Test
	void aFailureOfEveryKindIsUnreachable() {
		for (WatchKind kind : WatchKind.values()) {
			this.garmin.answer(kind, request -> Response.status(503));
		}

		assertThat(answer(TODAY, TODAY)).isEqualTo(new Unreachable());
	}

	@Test
	void aRangeAfterTodayThatIsRefusedIsAskedAgainUpToToday() {
		this.garmin.lastDay(TODAY);

		WatchReading reading = read(TODAY.minusDays(29), TODAY.plusDays(1));

		assertThat(reading.failed()).isEmpty();
		assertThat(reading.days()).hasSize(30).last().extracting(WatchDay::date).isEqualTo(TODAY);
		assertThat(this.garmin.requests(WatchKind.sleep)).extracting(Request::to)
			.containsExactly(TODAY.plusDays(1), TODAY);
	}

	@Test
	void aDayAfterTodayIsReadWhenGarminHasIt() {
		assertThat(read(TODAY, TODAY.plusDays(1)).days()).extracting(WatchDay::date)
			.containsExactly(TODAY, TODAY.plusDays(1));
	}

	@Test
	void aRangeUpToTodayThatIsRefusedIsNotAskedAgain() {
		this.garmin.answer(WatchKind.sleep, request -> Response.status(400));

		assertThat(read(TODAY, TODAY).failed()).contains(WatchKind.sleep);
		assertThat(this.garmin.requests(WatchKind.sleep)).hasSize(1);
	}

	@Test
	void aKeyWithSpacesAroundItIsTrimmed() {
		assertThat(this.client.check(new WatchKey("  " + FakeGarmin.KEY + " ")).block()).isEqualTo(new Accepted());
	}

	@ParameterizedTest
	@ValueSource(strings = { "fake\nkey", "fake\r\nX-Other: 1", "schlüssel", "" })
	void aKeyThatCannotBeOneIsRefusedWithoutARequest(String entered) {
		assertThat(this.client.check(new WatchKey(entered)).block()).isEqualTo(new Refused());
		assertThat(this.client.read(new WatchKey(entered), TODAY, TODAY, TODAY).block()).isEqualTo(new Refused());
		assertThat(this.garmin.requests()).isEmpty();
	}

	@Test
	void theKeyAndTheTokenAreInNoLogAndInNoException(CapturedOutput output) {
		everythingLogged(() -> {
			read(TODAY, TODAY);
			this.garmin.answer(WatchKind.hrv, request -> Response.ok(request.authorization()));
			read(TODAY, TODAY);
			this.garmin.exchange(request -> new Response(500, request.authorization(), null));
			this.client.check(KEY).block();
			assertThatThrownBy(() -> this.client.read(KEY, TODAY, TODAY.minusDays(1), TODAY).block())
				.satisfies(thrown -> {
					for (Throwable at = thrown; at != null; at = at.getCause()) {
						assertThat(String.valueOf(at)).doesNotContain(FakeGarmin.KEY, "fake-token");
					}
				});
		});

		assertThat(output).contains("Garmin").doesNotContain(FakeGarmin.KEY, "fake-token");
	}

	private static void everythingLogged(Runnable run) {
		Logger root = (Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME);
		Level before = root.getLevel();
		root.setLevel(Level.TRACE);
		try {
			run.run();
		}
		finally {
			root.setLevel(before);
		}
	}

	private static Response page(Request request, int all) {
		long start = Long.parseLong(request.query().get("start"));
		long end = Math.min(all, start + Long.parseLong(request.query().get("limit")));
		return Response
			.ok(FakeGarmin.list(LongStream.range(start, end).boxed().toList(), id -> FakeGarmin.activity(id, TODAY)));
	}

	private static void pause() {
		try {
			Thread.sleep(1000);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
		}
	}

	private static GarminClient client(String url) {
		return new GarminClient(url, JsonMapper.shared(), Clock.fixed(NOW, ZoneOffset.UTC), Duration.ofSeconds(5),
				Duration.ofSeconds(5), Duration.ZERO);
	}

	private Answer answer(LocalDate from, LocalDate to) {
		return this.client.read(KEY, from, to, TODAY).block();
	}

	private WatchReading read(LocalDate from, LocalDate to) {
		return assertThat(answer(from, to)).asInstanceOf(
				org.assertj.core.api.InstanceOfAssertFactories.type(Read.class))
			.actual()
			.reading();
	}

}
