package app.topend.api.wearable.adapter.out.garmin;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import app.topend.api.wearable.application.port.out.WatchSource;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.WatchDay;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import app.topend.api.wearable.domain.WatchReading;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import reactor.core.publisher.Mono;
import reactor.core.scheduler.Schedulers;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Garmin's official personal API (ADR 0021). The token is kept in memory only. Logs hold a kind, a
 * status code and counts: never the key, the token, a value or an answer's body.
 */
@Component
public class GarminClient implements WatchSource {

	private static final Logger log = LoggerFactory.getLogger(GarminClient.class);

	private static final Duration CONNECT = Duration.ofSeconds(10);

	private static final Duration ANSWER = Duration.ofSeconds(30);

	/** Three attempts of this length with their pauses end before the page stops waiting, after 60 seconds. */
	private static final Duration TOKEN_ANSWER = Duration.ofSeconds(15);

	private static final Duration TOKEN_PAUSE = Duration.ofSeconds(1);

	private static final int TOKEN_ATTEMPTS = 3;

	private static final Duration WAIT = Duration.ofHours(1);

	private static final int DAYS_PER_REQUEST = 31;

	private static final int PAGE = 100;

	/** So many single days in a row without a usable answer end the asking. */
	private static final int FAILURES = 3;

	private static final String SUMMARIES = "/usersummary-service/v2/dailysummaries";

	private static final Pattern BEARER_TOKEN = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

	private static final int NONE = 0;

	private static final int NO_CONTENT = 204;

	private static final int BAD_REQUEST = 400;

	private static final int UNAUTHORIZED = 401;

	private static final int FORBIDDEN = 403;

	private static final int TOO_MANY = 429;

	private static final int SERVER_ERROR = 500;

	private record Token(WatchKey key, String value) {

		@Override
		public String toString() {
			return "[token]";
		}

	}

	/** @param status {@link #NONE} when no answer came */
	private record Reply(int status, String retryAfter, byte[] body) {

		boolean ok() {
			return this.status >= 200 && this.status < 300;
		}

	}

	/** @param token of this read alone, so that a check of another key cannot take it away */
	private record Call(WatchKey key, LocalDate from, LocalDate to, LocalDate today, AtomicReference<Token> token) {
	}

	/** Ends the whole read. */
	private static final class Ended extends RuntimeException {

		private final transient Answer answer;

		private Ended(Answer answer) {
			super(answer.getClass().getSimpleName(), null, false, false);
			this.answer = answer;
		}

	}

	/** One kind could not be read. */
	private static final class KindFailed extends RuntimeException {

		private final int status;

		private KindFailed(int status) {
			super("status " + status, null, false, false);
			this.status = status;
		}

	}

	private final RestClient http;

	private final RestClient tokens;

	private final Duration tokenPause;

	private final JsonMapper json;

	private final Clock clock;

	private volatile Token token;

	@Autowired
	public GarminClient(@Value("${garmin.base-url:https://personal.connectapi.garmin.com}") String baseUrl,
			JsonMapper json) {
		this(baseUrl, json, Clock.systemUTC(), CONNECT, ANSWER, TOKEN_PAUSE);
	}

	public GarminClient(String baseUrl, JsonMapper json, Clock clock, Duration connect, Duration answer,
			Duration tokenPause) {
		HttpClient connections = HttpClient.newBuilder().connectTimeout(connect).build();
		this.http = http(baseUrl, connections, answer);
		this.tokens = http(baseUrl, connections, answer.compareTo(TOKEN_ANSWER) < 0 ? answer : TOKEN_ANSWER);
		this.tokenPause = tokenPause;
		this.json = json;
		this.clock = clock;
	}

	private static RestClient http(String baseUrl, HttpClient connections, Duration answer) {
		JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(connections);
		requests.setReadTimeout(answer);
		return RestClient.builder().baseUrl(baseUrl).requestFactory(requests).build();
	}

	@Override
	public Mono<Check> check(WatchKey key) {
		return Mono.<Check>fromCallable(() -> {
			try {
				this.token = exchange(key);
				return new Accepted();
			}
			catch (Ended ended) {
				return switch (ended.answer) {
					case Refused refused -> refused;
					case Limited limited -> limited;
					case Unreachable unreachable -> unreachable;
					case Read read -> throw new IllegalStateException("a check reads nothing");
				};
			}
		}).subscribeOn(Schedulers.boundedElastic());
	}

	@Override
	public Mono<Answer> read(WatchKey key, LocalDate from, LocalDate to, LocalDate today) {
		if (to.isBefore(from) || !to.isBefore(from.plusDays(DAYS_PER_REQUEST))) {
			return Mono.error(new IllegalArgumentException("a read takes 1 to " + DAYS_PER_REQUEST + " days"));
		}
		return Mono.fromCallable(() -> {
			try {
				return readAll(new Call(key, from, to, today, new AtomicReference<>(token(key))));
			}
			catch (Ended ended) {
				return ended.answer;
			}
		}).subscribeOn(Schedulers.boundedElastic());
	}

	@Override
	public Mono<Levels> levels(WatchKey key, List<Gap> gaps) {
		return Mono.fromCallable(() -> {
			Map<LocalDate, BodyBattery> found = new TreeMap<>();
			Set<LocalDate> answered = new HashSet<>();
			try {
				LocalDate from = gaps.stream().map(Gap::date).min(Comparator.naturalOrder()).orElseThrow();
				LocalDate to = gaps.stream().map(Gap::date).max(Comparator.naturalOrder()).orElseThrow();
				Call call = new Call(key, from, to, to, new AtomicReference<>(token(key)));
				Set<LocalDate> open = atBedtime(call, gaps, found);
				gaps.stream()
					.filter(gap -> !gap.onWaking() && !open.contains(gap.date()))
					.forEach(gap -> answered.add(gap.date()));
				onWaking(call, gaps.stream().filter(Gap::onWaking).map(Gap::date).toList(), open, found, answered);
				return new Levels(found, answered, null);
			}
			catch (Ended ended) {
				return new Levels(found, answered, ended.answer);
			}
		}).subscribeOn(Schedulers.boundedElastic());
	}

	/** Garmin keeps the last value before sleep with the day before the night ended. Answers the days it failed for. */
	private Set<LocalDate> atBedtime(Call call, List<Gap> gaps, Map<LocalDate, BodyBattery> found) {
		Set<LocalDate> missing = gaps.stream().filter(Gap::atBedtime).map(Gap::date).collect(Collectors.toSet());
		if (missing.isEmpty()) {
			return Set.of();
		}
		try {
			for (JsonNode row : rows(call, SUMMARIES + "?startDate={from}&endDate={to}", call.from().minusDays(1),
					call.to().minusDays(1))) {
				Integer level = level(row.path("bodyBattery").path("endOfDayValue"));
				LocalDate evening = Rows.date(row, "calendarDate", level != null);
				if (level != null && missing.contains(evening.plusDays(1))) {
					found.put(evening.plusDays(1), new BodyBattery(level, null));
				}
			}
			return Set.of();
		}
		catch (KindFailed ex) {
			log.warn("Garmin: Body Battery at bedtime could not be read, status {}", ex.status);
		}
		catch (Rows.Unreadable ex) {
			log.warn("Garmin: Body Battery at bedtime came in an unexpected shape: {}", ex.field());
		}
		return missing;
	}

	private void onWaking(Call call, List<LocalDate> dates, Set<LocalDate> open, Map<LocalDate, BodyBattery> found,
			Set<LocalDate> answered) {
		int asked = 0;
		int values = 0;
		int failures = 0;
		try {
			for (LocalDate date : dates) {
				asked++;
				try {
					Integer level = atWakeTime(call, date);
					failures = 0;
					if (level != null) {
						values++;
						found.merge(date, new BodyBattery(null, level),
								(evening, morning) -> new BodyBattery(evening.atBedtime(), morning.onWaking()));
					}
					if (!open.contains(date)) {
						answered.add(date);
					}
				}
				catch (KindFailed ex) {
					log.warn("Garmin: Body Battery of a single day could not be read, status {}", ex.status);
					failures++;
				}
				catch (Rows.Unreadable ex) {
					log.warn("Garmin: Body Battery of a single day came in an unexpected shape: {}", ex.field());
					failures++;
				}
				if (failures == FAILURES) {
					throw new Ended(new Unreachable());
				}
			}
		}
		finally {
			if (asked > 0) {
				log.info("Garmin read: {} single days for Body Battery on waking, {} with a value", asked, values);
			}
		}
	}

	/** Null when Garmin has none for the day. */
	private Integer atWakeTime(Call call, LocalDate date) {
		Reply reply = answer(call, "/usersummary-service/usersummary/daily?calendarDate={date}", date);
		if (reply.ok() && reply.body().length == 0) {
			return null;
		}
		JsonNode summary = reply.ok() ? parse(reply) : null;
		if (summary == null) {
			throw new KindFailed(reply.status());
		}
		if (summary.isNull() || summary.isArray() && summary.isEmpty()) {
			return null;
		}
		if (!summary.isObject()) {
			throw new Rows.Unreadable("the day");
		}
		LocalDate given = Rows.date(summary, "calendarDate", false);
		if (given != null && !given.equals(date)) {
			throw new Rows.Unreadable("calendarDate");
		}
		return level(summary.path("bodyBatteryAtWakeTime"));
	}

	/** Garmin gives Body Battery from 5 to 100; anything else is no value. */
	private static Integer level(JsonNode value) {
		return value.isNumber() && value.asDouble() >= 5 && value.asDouble() <= 100
				? (Integer) (int) Math.round(value.asDouble()) : null;
	}

	private Token token(WatchKey key) {
		Token last = this.token;
		if (last != null && last.key().equals(key)) {
			return last;
		}
		Token next = exchange(key);
		this.token = next;
		return next;
	}

	private Answer readAll(Call call) {
		Set<WatchKind> failed = EnumSet.noneOf(WatchKind.class);
		Map<LocalDate, Integer> naps = new TreeMap<>();
		Map<LocalDate, Night> nights = kind(WatchKind.sleep, failed, Map.of(), () -> nights(call, naps));
		Map<LocalDate, Hrv> hrv = kind(WatchKind.hrv, failed, Map.of(), () -> hrv(call));
		Map<LocalDate, BodyBattery> batteries = Map.of();
		if (failed.contains(WatchKind.sleep)) {
			// without the nights there is no bedtime to find a reading for
			failed.add(WatchKind.bodyBattery);
		}
		else {
			batteries = kind(WatchKind.bodyBattery, failed, Map.of(), () -> batteries(call, nights));
		}
		Set<LocalDate> withWatchData = new HashSet<>();
		Map<LocalDate, Integer> resting = kind(WatchKind.restingHeartRate, failed, Map.of(),
				() -> restingHeartRates(call, withWatchData));
		Collection<Activity> activities = kind(WatchKind.activities, failed, List.of(), () -> activities(call));
		if (failed.size() == WatchKind.values().length) {
			return new Unreachable();
		}
		List<WatchDay> days = new ArrayList<>();
		for (LocalDate date = call.from(); !date.isAfter(call.to()); date = date.plusDays(1)) {
			WatchDay day = new WatchDay(date, nights.get(date), failed.contains(WatchKind.sleep) ? null : naps.get(date),
					hrv.get(date), batteries.get(date), resting.get(date));
			if (!day.equals(new WatchDay(date, null, null, null, null, null))) {
				days.add(day);
			}
		}
		log.info("Garmin read: {} days, {} activities, failed {}", days.size(), activities.size(), failed);
		return new Read(new WatchReading(days, List.copyOf(activities), failed,
				failed.contains(WatchKind.restingHeartRate) ? Set.of() : withWatchData));
	}

	private <T> T kind(WatchKind kind, Set<WatchKind> failed, T nothing, Supplier<T> read) {
		try {
			return read.get();
		}
		catch (KindFailed ex) {
			log.warn("Garmin: {} could not be read, status {}", kind, ex.status);
		}
		catch (Rows.Unreadable ex) {
			log.warn("Garmin: {} came in an unexpected shape: {}", kind, ex.field());
		}
		failed.add(kind);
		return nothing;
	}

	private Map<LocalDate, Night> nights(Call call, Map<LocalDate, Integer> naps) {
		Map<LocalDate, Night> nights = new TreeMap<>();
		for (JsonNode row : daily(call, call.from(), "/sleep-service/sleep/dailySleepSummariesByDate")) {
			Instant start = Rows.instant(row, "sleepStartTimestampGMT");
			Instant end = Rows.instant(row, "sleepEndTimestampGMT");
			Long deep = Rows.seconds(row, "deepSleepSeconds");
			Long light = Rows.seconds(row, "lightSleepSeconds");
			Long rem = Rows.seconds(row, "remSleepSeconds");
			Long awake = Rows.seconds(row, "awakeSleepSeconds");
			Long unmeasured = Rows.seconds(row, "unmeasurableSleepSeconds");
			Integer score = Rows.whole(row, "sleepScores.overall.value");
			Long nap = Rows.seconds(row, "napTimeSeconds");
			LocalDate date = Rows.date(row, "calendarDate", start != null || end != null || score != null || some(deep)
					|| some(light) || some(rem) || some(awake) || some(unmeasured) || some(nap));
			if (date == null) {
				continue;
			}
			if (start != null && end != null) {
				nights.put(date, Night.ofSeconds(start, end, deep, light, rem, awake, unmeasured, score));
			}
			else if (some(deep) || some(light) || some(rem)) {
				throw new Rows.Unreadable(start == null ? "sleepStartTimestampGMT" : "sleepEndTimestampGMT");
			}
			if (some(nap) || nap != null && nights.containsKey(date)) {
				naps.put(date, Math.toIntExact(Math.round(nap / 60.0)));
			}
		}
		return nights;
	}

	private static boolean some(Long seconds) {
		return seconds != null && seconds > 0;
	}

	private Map<LocalDate, Hrv> hrv(Call call) {
		Map<LocalDate, Hrv> nights = new TreeMap<>();
		for (JsonNode row : upToToday(call,
				to -> rows(call, "/hrv-service/hrv/daily/{from}/{to}", call.from(), to))) {
			Hrv hrv = new Hrv(Rows.whole(row, "lastNightAvg"), Rows.whole(row, "baseline.balancedLow"),
					Rows.whole(row, "baseline.balancedUpper"), Rows.word(row.path("status")));
			if (hrv.equals(new Hrv(null, null, null, null))) {
				continue;
			}
			LocalDate date = Rows.date(row, "calendarDate",
					hrv.lastNight() != null || hrv.balancedLow() != null || hrv.balancedHigh() != null);
			if (date != null) {
				nights.put(date, hrv);
			}
		}
		return nights;
	}

	/** The first night can begin on the evening before the range, so that day's report is read too. */
	private Map<LocalDate, BodyBattery> batteries(Call call, Map<LocalDate, Night> nights) {
		String path = "/wellness-service/wellness/bodyBattery/reports/daily";
		LocalDate evening = call.from().minusDays(1);
		List<JsonNode> reports = new ArrayList<>();
		if (call.to().isBefore(evening.plusDays(DAYS_PER_REQUEST))) {
			reports.addAll(daily(call, evening, path));
		}
		else {
			reports.addAll(rows(call, path + "?startDate={from}&endDate={to}", evening, evening));
			reports.addAll(daily(call, call.from(), path));
		}
		List<BodyBattery.Reading> readings = new ArrayList<>();
		reports.forEach(report -> readings.addAll(BodyBatteryReport.readings(report)));
		Map<LocalDate, BodyBattery> batteries = new TreeMap<>();
		nights.forEach((date, night) -> {
			BodyBattery battery = BodyBattery.of(night, readings);
			if (battery != null) {
				batteries.put(date, battery);
			}
		});
		return batteries;
	}

	private Map<LocalDate, Integer> restingHeartRates(Call call, Set<LocalDate> withWatchData) {
		Map<LocalDate, Integer> resting = new TreeMap<>();
		for (JsonNode row : daily(call, call.from(), SUMMARIES)) {
			boolean watchData = row.path("includesWellnessData").asBoolean(false);
			Integer value = Rows.whole(row, "heartRate.restingValue");
			LocalDate date = Rows.date(row, "calendarDate", watchData || value != null);
			if (date == null) {
				continue;
			}
			if (watchData) {
				withWatchData.add(date);
			}
			if (value != null) {
				resting.put(date, value);
			}
		}
		return resting;
	}

	private Collection<Activity> activities(Call call) {
		return upToToday(call, to -> {
			Map<String, Activity> found = new LinkedHashMap<>();
			int start = 0;
			List<JsonNode> page;
			do {
				page = rows(call, "/activitylist-service/activities/search/activities"
						+ "?start={start}&limit={limit}&startDate={from}&endDate={to}&excludeChildren=true", start,
						PAGE, call.from(), to);
				int before = found.size();
				page.stream().map(GarminClient::activity).forEach(each -> found.put(each.id(), each));
				if (!page.isEmpty() && found.size() == before) {
					// the same page again: going on would never end
					throw new Rows.Unreadable("activityId");
				}
				start += page.size();
			}
			while (page.size() >= PAGE);
			found.values().removeIf(each -> each.day().isBefore(call.from()) || each.day().isAfter(call.to()));
			return found.values();
		});
	}

	private static Activity activity(JsonNode row) {
		JsonNode id = row.path("activityId");
		Instant start = Rows.instant(row, "startTimeGMT");
		LocalDateTime startLocal = Rows.dateTime(row, "startTimeLocal");
		if (!id.isIntegralNumber() || start == null || startLocal == null) {
			throw new Rows.Unreadable(
					!id.isIntegralNumber() ? "activityId" : start == null ? "startTimeGMT" : "startTimeLocal");
		}
		return new Activity(id.asString(), Rows.word(row.path("activityType").path("typeKey")), start,
				startLocal, Rows.seconds(row, "duration"), Rows.decimal(row.path("distance")),
				Rows.whole(row, "calories"), Rows.whole(row, "bmrCalories"), Rows.whole(row, "averageHR"),
				Rows.whole(row, "maxHR"),
				Rows.decimal(row.path("activityTrainingLoad")), Rows.decimal(row.path("aerobicTrainingEffect")),
				Rows.decimal(row.path("anaerobicTrainingEffect")), Rows.word(row.path("trainingEffectLabel")));
	}

	private List<JsonNode> daily(Call call, LocalDate from, String path) {
		return upToToday(call, to -> rows(call, path + "?startDate={from}&endDate={to}", from, to));
	}

	/** Garmin may refuse a range with a day that has not begun for the owner. */
	private static <T> T upToToday(Call call, Function<LocalDate, T> read) {
		try {
			return read.apply(call.to());
		}
		catch (KindFailed ex) {
			if (ex.status == BAD_REQUEST && call.to().isAfter(call.today()) && !call.from().isAfter(call.today())) {
				return read.apply(call.today());
			}
			throw ex;
		}
	}

	/** Ends the read when Garmin asks to wait. */
	private Reply answer(Call call, String uri, Object... variables) {
		Reply reply = get(call, uri, variables);
		if (reply.status() == UNAUTHORIZED) {
			this.token = null;
			call.token().set(token(call.key()));
			reply = get(call, uri, variables);
		}
		if (reply.status() == TOO_MANY) {
			throw new Ended(limited(reply));
		}
		return reply;
	}

	private List<JsonNode> rows(Call call, String uri, Object... variables) {
		Reply reply = answer(call, uri, variables);
		if (reply.status() == NO_CONTENT) {
			return List.of();
		}
		JsonNode answer = reply.ok() ? parse(reply) : null;
		if (answer == null) {
			throw new KindFailed(reply.status());
		}
		return Rows.of(answer);
	}

	private Reply get(Call call, String uri, Object... variables) {
		return send(this.http.get().uri(uri, variables).accept(MediaType.APPLICATION_JSON),
				"Bearer " + call.token().get().value());
	}

	private Token exchange(WatchKey key) {
		if (!key.wellFormed()) {
			throw new Ended(new Refused());
		}
		Reply reply = askForToken(key);
		for (int attempt = 1; attempt < TOKEN_ATTEMPTS && passing(reply); attempt++) {
			pause();
			reply = askForToken(key);
		}
		return switch (reply.status()) {
			case BAD_REQUEST, UNAUTHORIZED, FORBIDDEN -> throw new Ended(new Refused());
			case TOO_MANY -> throw new Ended(limited(reply));
			default -> {
				if (!reply.ok()) {
					throw new Ended(new Unreachable());
				}
				String value = new String(reply.body(), StandardCharsets.UTF_8).strip();
				if (!BEARER_TOKEN.matcher(value).matches()) {
					log.warn("Garmin: no usable token in the answer, status {}", reply.status());
					throw new Ended(new Unreachable());
				}
				yield new Token(key, value);
			}
		};
	}

	private Reply askForToken(WatchKey key) {
		Reply reply = send(this.tokens.method(HttpMethod.POST)
			.uri("/personalapitoken-service/personal-api/personal-api-key/token")
			.accept(MediaType.ALL), "ApiKey " + key.value());
		if (!reply.ok()) {
			log.warn("Garmin: no token, status {}", reply.status());
		}
		return reply;
	}

	/** Garmin's token service answers 504 now and then, and the next request goes through. */
	private static boolean passing(Reply reply) {
		return reply.status() == NONE || reply.status() >= SERVER_ERROR;
	}

	private void pause() {
		try {
			Thread.sleep(this.tokenPause);
		}
		catch (InterruptedException ex) {
			Thread.currentThread().interrupt();
			throw new Ended(new Unreachable());
		}
	}

	private static Reply send(RestClient.RequestHeadersSpec<?> request, String authorization) {
		try {
			return request.header(HttpHeaders.AUTHORIZATION, authorization)
				.exchange((sent, response) -> new Reply(response.getStatusCode().value(),
						response.getHeaders().getFirst(HttpHeaders.RETRY_AFTER), response.getBody().readAllBytes()));
		}
		catch (RestClientException ex) {
			return new Reply(NONE, null, new byte[0]);
		}
	}

	/** Null when it is no JSON; the parser's own message can quote the answer, so it goes no further. */
	private JsonNode parse(Reply reply) {
		try {
			return this.json.readTree(reply.body());
		}
		catch (JacksonException ex) {
			return null;
		}
	}

	private Limited limited(Reply reply) {
		Instant now = this.clock.instant();
		Instant named = named(reply.retryAfter(), now);
		return new Limited(named != null && named.isAfter(now) ? named : now.plus(WAIT));
	}

	private static Instant named(String retryAfter, Instant now) {
		if (retryAfter == null) {
			return null;
		}
		String text = retryAfter.strip();
		try {
			return text.chars().allMatch(Character::isDigit) ? now.plusSeconds(Long.parseLong(text))
					: ZonedDateTime.parse(text, DateTimeFormatter.RFC_1123_DATE_TIME).toInstant();
		}
		catch (DateTimeException | ArithmeticException | NumberFormatException ex) {
			return null;
		}
	}

}
