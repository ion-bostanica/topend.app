package app.topend.api.wearable.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.SavedDay;
import app.topend.api.wearable.domain.WatchDay;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.mongodb.client.result.DeleteResult;
import org.bson.Document;
import org.springframework.data.annotation.Id;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code wearable_days}: one document per calendar day, with the date as its id. */
@Component
public class MongoWatchDayStore implements WatchDayStore, Records {

	static final String DAYS = "wearable_days";

	private final ReactiveMongoTemplate mongo;

	public MongoWatchDayStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	/**
	 * Dates are text, so that no time zone can move them.
	 *
	 * @param batteryAsked for the sync only; left out unless true, as in every document from before it
	 */
	record DayDocument(@Id String date, String source, Night night, Integer napMin, Hrv hrv, BodyBattery bodyBattery,
			Integer restingHeartRate, boolean watchData, boolean complete, Instant savedAt,
			@JsonIgnore Boolean batteryAsked) {

		static DayDocument of(SavedDay saved) {
			WatchDay day = saved.day();
			return new DayDocument(day.date().toString(), MongoActivityStore.SOURCE, day.night(), day.napMin(),
					day.hrv(), day.bodyBattery(), day.restingHeartRate(), saved.watchData(), saved.complete(),
					saved.savedAt(), saved.batteryAsked() ? true : null);
		}

		SavedDay saved() {
			return new SavedDay(new WatchDay(LocalDate.parse(this.date), this.night, this.napMin, this.hrv,
					this.bodyBattery, this.restingHeartRate), this.watchData, this.complete, this.savedAt,
					Boolean.TRUE.equals(this.batteryAsked));
		}

	}

	@Override
	public Flux<SavedDay> between(LocalDate from, LocalDate to) {
		return this.mongo.find(range(from, to), DayDocument.class, DAYS).map(DayDocument::saved);
	}

	@Override
	public Flux<LocalDate> dates(LocalDate from, LocalDate to) {
		return dates(range(from, to));
	}

	@Override
	public Flux<LocalDate> incomplete() {
		return dates(Query.query(Criteria.where("complete").is(false)).with(Sort.by("_id").descending()));
	}

	@Override
	public Flux<SavedDay> withoutBattery(LocalDate last) {
		return this.mongo
			.find(Query
				.query(Criteria.where("_id")
					.lte(last.toString())
					.and("night")
					.ne(null)
					.and("batteryAsked")
					.ne(true)
					.orOperator(Criteria.where("bodyBattery.atBedtime").is(null),
							Criteria.where("bodyBattery.onWaking").is(null)))
				.with(Sort.by("_id").descending()), DayDocument.class, DAYS)
			.map(DayDocument::saved);
	}

	@Override
	public Mono<Boolean> watchDataAfter(LocalDate date) {
		return dates(Query.query(Criteria.where("_id").gt(date.toString()).and("watchData").is(true)).limit(1))
			.hasElements();
	}

	@Override
	public Mono<Boolean> anyNight() {
		return this.mongo.exists(Query.query(Criteria.where("night").ne(null)), DAYS);
	}

	private static Query range(LocalDate from, LocalDate to) {
		return Query.query(Criteria.where("_id").gte(from.toString()).lte(to.toString()));
	}

	private Flux<LocalDate> dates(Query query) {
		query.fields().include("_id");
		return this.mongo.find(query, Document.class, DAYS).map(found -> LocalDate.parse(found.getString("_id")));
	}

	@Override
	public Mono<Void> save(Collection<SavedDay> days) {
		return Flux.fromIterable(days).concatMap(day -> this.mongo.save(DayDocument.of(day), DAYS)).then();
	}

	@Override
	public Mono<Void> reopenSavedAfter(Instant instant) {
		return this.mongo
			.updateMulti(Query.query(Criteria.where("savedAt").gt(instant)), Update.update("complete", false), DAYS)
			.then();
	}

	@Override
	public Part part() {
		return Part.sleep;
	}

	/** Counts a day with a night and an activity once, so the activity store counts none. */
	@Override
	public Mono<Live> live() {
		return Flux
			.concat(dates(Query.query(Criteria.where("night").ne(null))).map(LocalDate::toString),
					this.mongo.findDistinct(new Query(), "day", MongoActivityStore.ACTIVITIES, String.class))
			.distinct()
			.count()
			.map(Live::ofDays);
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("watchDays", DAYS, List.of("savedAt"),
				this.mongo.find(new Query().with(Sort.by("_id")), DayDocument.class, DAYS),
				this.mongo.remove(new Query(), DAYS).map(DeleteResult::getDeletedCount)));
	}

}
