package app.topend.api.wearable.adapter.out.garmin;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import app.topend.api.wearable.domain.WatchKind;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Garmin on a free local port, with invented nights and activities. Every day asked for has a night
 * from 22:30 to 06:10 GMT and an activity at 17:00 GMT. Its answers are full of what TopEnd must not
 * keep ({@link #PERSONAL}). A test replaces the answer of one kind, or of the key's exchange.
 */
public final class FakeGarmin implements AutoCloseable {

	public static final String KEY = "fake-garmin-key-7f3a";

	public static final List<String> PERSONAL = List.of("Invented Owner", "invented_account", "Lunch Run in Oldtown",
			"Oldtown", "48.1371", "11.5754", "photos.example.org", "Morning lap with Alex");

	private static final String TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";

	private static final Map<WatchKind, String> PATHS = Map.of(WatchKind.sleep,
			"/sleep-service/sleep/dailySleepSummariesByDate", WatchKind.hrv, "/hrv-service/hrv/daily/",
			WatchKind.bodyBattery, "/wellness-service/wellness/bodyBattery/reports/daily",
			WatchKind.restingHeartRate, "/usersummary-service/v2/dailysummaries", WatchKind.activities,
			"/activitylist-service/activities/search/activities");

	/** One calendar day per request, unlike every other path. */
	private static final String SINGLE_DAY = "/usersummary-service/usersummary/daily";

	/** @param kind null for the exchange of the key; Body Battery for a single day too */
	public record Request(WatchKind kind, String method, String path, Map<String, String> query,
			String authorization, String accept) {

		public boolean singleDay() {
			return this.path.equals(SINGLE_DAY);
		}

		public LocalDate from() {
			if (singleDay()) {
				return LocalDate.parse(this.query.get("calendarDate"));
			}
			return LocalDate.parse(this.kind == WatchKind.hrv ? this.path.split("/")[4] : this.query.get("startDate"));
		}

		public LocalDate to() {
			if (singleDay()) {
				return from();
			}
			return LocalDate.parse(this.kind == WatchKind.hrv ? this.path.split("/")[5] : this.query.get("endDate"));
		}

	}

	/** @param retryAfter null for none */
	public record Response(int status, String body, String retryAfter) {

		public static Response ok(String body) {
			return new Response(200, body, null);
		}

		public static Response status(int status) {
			return new Response(status, "{\"message\":\"Invented Owner\"}", null);
		}

		public static Response tooMany(String retryAfter) {
			return new Response(429, "", retryAfter);
		}

	}

	private final HttpServer server;

	private final ExecutorService threads = Executors.newCachedThreadPool();

	private final List<Request> requests = new CopyOnWriteArrayList<>();

	private final Map<WatchKind, Function<Request, Response>> answers = new ConcurrentHashMap<>();

	private volatile Function<Request, Response> exchange = request -> ("ApiKey " + KEY)
		.equals(request.authorization()) ? newToken() : Response.status(401);

	private volatile Function<Request, Response> singleDay = this::usual;

	private volatile int tokens;

	private volatile String token;

	private volatile Predicate<LocalDate> recorded = day -> true;

	private volatile LocalDate lastDay = LocalDate.MAX;

	public FakeGarmin() {
		try {
			this.server = HttpServer.create(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), 0), 0);
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
		this.server.createContext("/", this::handle);
		this.server.setExecutor(this.threads);
		this.server.start();
	}

	public String url() {
		return "http://127.0.0.1:" + this.server.getAddress().getPort();
	}

	public void answer(WatchKind kind, Function<Request, Response> answer) {
		this.answers.put(kind, answer);
	}

	/** Replaces the answer for a single day. */
	public void answerSingleDay(Function<Request, Response> answer) {
		this.singleDay = answer;
	}

	/** Back to the invented answer. */
	public void answerAsUsual(WatchKind kind) {
		this.answers.remove(kind);
	}

	public void exchange(Function<Request, Response> answer) {
		this.exchange = answer;
	}

	/** The token given last is no longer accepted. */
	public void endToken() {
		this.token = null;
	}

	/** The days Garmin holds anything for; every day at first. */
	public void recorded(Predicate<LocalDate> days) {
		this.recorded = days;
	}

	/** A range that ends later is answered with 400. */
	public void lastDay(LocalDate day) {
		this.lastDay = day;
	}

	public Response newToken() {
		this.token = "eyJhbGciOiJub25lIn0.fake-token-" + ++this.tokens + ".c2lnbmF0dXJl_-";
		return Response.ok(this.token);
	}

	public List<Request> requests() {
		return List.copyOf(this.requests);
	}

	/** @param kind null for the exchange of the key */
	public List<Request> requests(WatchKind kind) {
		return this.requests.stream().filter(request -> request.kind() == kind).toList();
	}

	public List<LocalDate> singleDays() {
		return this.requests.stream().filter(Request::singleDay).map(Request::from).toList();
	}

	@Override
	public void close() {
		this.server.stop(0);
		this.threads.shutdownNow();
	}

	/** The usual answer to a request, for a test that changes only some of them. */
	public Response usual(Request request) {
		if (!("Bearer " + this.token).equals(request.authorization())) {
			return Response.status(401);
		}
		if (request.to().isAfter(this.lastDay)) {
			return Response.status(400);
		}
		if (request.singleDay()) {
			return Response.ok(singleDay(request.from(), this.recorded.test(request.from()) ? "74" : "null"));
		}
		List<LocalDate> days = request.from()
			.datesUntil(request.to().plusDays(1))
			.filter(this.recorded)
			.toList();
		return Response.ok(switch (request.kind()) {
			case sleep -> list(days, FakeGarmin::sleep);
			case hrv -> "{\"userName\":\"invented_account\",\"hrvSummaries\":" + list(days, FakeGarmin::hrv) + "}";
			case bodyBattery -> list(days, FakeGarmin::bodyBattery);
			case restingHeartRate -> list(days, FakeGarmin::summary);
			case activities -> {
				int start = Integer.parseInt(request.query().get("start"));
				int limit = Integer.parseInt(request.query().get("limit"));
				yield list(days.reversed().stream().skip(start).limit(limit).toList(),
						day -> activity(day.toEpochDay(), day));
			}
		});
	}

	public static <T> String list(List<T> each, Function<T, String> json) {
		return each.stream().map(json).collect(Collectors.joining(",", "[", "]"));
	}

	public static String sleep(LocalDate day) {
		return """
				{"calendarDate":"%s","userName":"invented_account","sleepStartTimestampGMT":%d,
				"sleepEndTimestampGMT":%d,"deepSleepSeconds":4830,"lightSleepSeconds":15270,"remSleepSeconds":5430,
				"awakeSleepSeconds":1170,"unmeasurableSleepSeconds":900,"napTimeSeconds":1200,
				"sleepScores":{"overall":{"value":82,"qualifierKey":"GOOD"},"remPercentage":{"value":20}}}
				""".formatted(day, millis(day.minusDays(1), 22 * 60 + 30), millis(day, 6 * 60 + 10));
	}

	public static String hrv(LocalDate day) {
		return """
				{"calendarDate":"%s","weeklyAvg":50,"lastNightAvg":52,"status":"BALANCED",
				"baseline":{"lowUpper":40,"balancedLow":45,"balancedUpper":61}}""".formatted(day);
	}

	/** A reading every ten minutes: 20 at 22:30 and 75 at 06:10. */
	public static String bodyBattery(LocalDate day) {
		List<Integer> minutes = java.util.stream.IntStream.range(0, 144).mapToObj(each -> each * 10).toList();
		return """
				{"date":"%s","charged":55,"drained":50,
				"bodyBatteryValueDescriptorDTOList":[
				{"bodyBatteryValueDescriptorIndex":0,"bodyBatteryValueDescriptorKey":"timestamp"},
				{"bodyBatteryValueDescriptorIndex":1,"bodyBatteryValueDescriptorKey":"bodyBatteryLevel"}],
				"bodyBatteryValuesArray":%s}""".formatted(day, list(minutes,
				minute -> "[%d,%d]".formatted(millis(day, minute), minute == 1350 ? 20 : minute == 370 ? 75 : 50)));
	}

	public static String summary(LocalDate day) {
		return """
				{"calendarDate":"%s","userName":"Invented Owner","includesWellnessData":true,
				"heartRate":{"minValue":44,"restingValue":48},
				"bodyBattery":{"minValue":12,"maxValue":93,"latestValue":37,"endOfDayValue":21}}""".formatted(day);
	}

	public static String singleDay(LocalDate day, String atWakeTime) {
		return """
				{"calendarDate":"%s","userProfileId":4711,"includesWellnessData":true,"bodyBatteryHighestValue":93,
				"bodyBatteryLowestValue":12,"bodyBatteryMostRecentValue":37,"bodyBatteryAtWakeTime":%s}"""
			.formatted(day, atWakeTime);
	}

	/** A report as Garmin sends it for an older day. */
	public static String bodyBatteryWithoutReadings(LocalDate day) {
		return "{\"date\":\"%s\",\"charged\":null,\"drained\":null,\"bodyBatteryValuesArray\":[]}".formatted(day);
	}

	public static String activity(long id, LocalDate day) {
		return """
				{"activityId":%d,"activityName":"Lunch Run in Oldtown","description":"Morning lap with Alex",
				"startTimeGMT":"%s 17:00:00","startTimeLocal":"%s 18:00:00",
				"activityType":{"typeId":1,"typeKey":"running"},"duration":2710.6,"distance":8012.5,
				"calories":612.0,"bmrCalories":58.0,"averageHR":148.0,"maxHR":171.0,"activityTrainingLoad":131.4,
				"aerobicTrainingEffect":3.4,"anaerobicTrainingEffect":0.6,"trainingEffectLabel":"TEMPO",
				"startLatitude":48.1371,"startLongitude":11.5754,"locationName":"Oldtown",
				"ownerFullName":"Invented Owner","ownerDisplayName":"invented_account",
				"ownerProfileImageUrlSmall":"https://photos.example.org/1.jpg"}""".formatted(id, day, day);
	}

	private static long millis(LocalDate day, int minute) {
		return (day.toEpochDay() * 1440 + minute) * 60_000;
	}

	private void handle(HttpExchange exchange) throws IOException {
		try (exchange) {
			String path = exchange.getRequestURI().getPath();
			WatchKind kind = PATHS.entrySet()
				.stream()
				.filter(each -> path.startsWith(each.getValue()))
				.map(Map.Entry::getKey)
				.findAny()
				.orElse(path.equals(SINGLE_DAY) ? WatchKind.bodyBattery : null);
			Request request = new Request(kind, exchange.getRequestMethod(), path,
					UriComponentsBuilder.fromUri(exchange.getRequestURI()).build().getQueryParams().toSingleValueMap(),
					exchange.getRequestHeaders().getFirst("Authorization"),
					exchange.getRequestHeaders().getFirst("Accept"));
			this.requests.add(request);
			Response response;
			if (request.singleDay()) {
				response = this.singleDay.apply(request);
			}
			else if (kind != null) {
				response = this.answers.getOrDefault(kind, this::usual).apply(request);
			}
			else {
				response = path.equals(TOKEN_PATH) && request.method().equals("POST") ? this.exchange.apply(request)
						: Response.status(404);
			}
			if (response.retryAfter() != null) {
				exchange.getResponseHeaders().set("Retry-After", response.retryAfter());
			}
			byte[] body = response.body().getBytes(StandardCharsets.UTF_8);
			if (response.status() == 204 || body.length == 0) {
				exchange.sendResponseHeaders(response.status(), -1);
			}
			else {
				exchange.getResponseHeaders()
					.set("Content-Type", kind == null && response.status() == 200 ? "text/plain" : "application/json");
				exchange.sendResponseHeaders(response.status(), body.length);
				exchange.getResponseBody().write(body);
			}
		}
	}

}
