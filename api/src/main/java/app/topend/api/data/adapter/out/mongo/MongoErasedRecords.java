package app.topend.api.data.adapter.out.mongo;

import java.time.Instant;
import java.util.List;

import app.topend.api.data.application.port.out.ErasedRecords;
import app.topend.api.data.application.port.out.Records.Kind;
import com.mongodb.ErrorCategory;
import com.mongodb.MongoWriteException;
import com.mongodb.client.model.ReplaceOptions;
import com.mongodb.reactivestreams.client.MongoCollection;
import org.bson.BsonArray;
import org.bson.BsonDateTime;
import org.bson.BsonDocument;
import org.bson.BsonMaxKey;
import org.bson.BsonNull;
import org.bson.BsonString;
import org.bson.BsonValue;
import org.bson.RawBsonDocument;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * Erased documents of {@code meals} lie in {@code erased_meals} as {@code {_id: {erase, id}, doc}}, so
 * the same id can stand in two erases. Documents are copied as raw BSON, never through a class.
 */
@Component
public class MongoErasedRecords implements ErasedRecords {

	public static final String PREFIX = "erased_";

	private final ReactiveMongoTemplate mongo;

	public MongoErasedRecords(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Flux<Saved> savedUpTo(Instant instant, Kind kind) {
		return live(kind).flatMapMany(live -> live.find(upTo(instant, kind.savedAt())))
			.map(document -> saved(kind, document));
	}

	/** A document without any saved time counts as saved before, or an erase would leave it behind. */
	private static BsonDocument upTo(Instant instant, List<String> fields) {
		BsonArray either = new BsonArray();
		BsonDocument earlierFieldsEmpty = new BsonDocument();
		for (String field : fields) {
			either.add(earlierFieldsEmpty.clone()
				.append(field, new BsonDocument("$lte", new BsonDateTime(instant.toEpochMilli()))));
			earlierFieldsEmpty.append(field, BsonNull.VALUE);
		}
		either.add(earlierFieldsEmpty);
		return new BsonDocument("$or", either);
	}

	@Override
	public Mono<Void> copyAside(String erase, Kind kind, Saved saved) {
		BsonDocument key = key(erase, saved);
		return aside(kind)
			.flatMap(aside -> Mono.from(aside.replaceOne(new BsonDocument("_id", key),
					new BsonDocument("_id", key).append("doc", document(saved)), new ReplaceOptions().upsert(true))))
			.then();
	}

	@Override
	public Mono<Boolean> removeLive(Kind kind, Saved saved) {
		return live(kind).flatMap(live -> Mono.from(live.deleteOne(unchanged(saved))))
			.map(result -> result.getDeletedCount() == 1);
	}

	@Override
	public Flux<Saved> aside(String erase, Kind kind) {
		return aside(kind).flatMapMany(aside -> aside.find(of(erase)))
			.map(copy -> saved(kind, copy.getDocument("doc")));
	}

	@Override
	public Mono<Void> bringBack(Kind kind, Saved saved) {
		return live(kind).flatMap(live -> Mono.from(live.insertOne(document(saved)))
			.then()
			.onErrorResume(MongoErasedRecords::idIsTaken, taken -> replaceEarlier(live, kind, saved, taken)));
	}

	private Mono<Void> replaceEarlier(MongoCollection<BsonDocument> live, Kind kind, Saved saved, Throwable taken) {
		return Mono.from(live.find(new BsonDocument("_id", (BsonValue) saved.id())))
			.switchIfEmpty(Mono.error(taken))
			.map(document -> saved(kind, document))
			.filter(current -> savedLater(saved, current))
			.flatMap(earlier -> Mono.from(live.replaceOne(unchanged(earlier), document(saved)))
				.flatMap(result -> result.getMatchedCount() == 1 ? Mono.empty()
						: replaceEarlier(live, kind, saved, taken)));
	}

	private static boolean savedLater(Saved one, Saved other) {
		return one.savedAt() != null && (other.savedAt() == null || one.savedAt().isAfter(other.savedAt()));
	}

	private static boolean idIsTaken(Throwable failed) {
		return failed instanceof MongoWriteException write
				&& write.getError().getCategory() == ErrorCategory.DUPLICATE_KEY;
	}

	@Override
	public Mono<Void> dropCopy(String erase, Kind kind, Saved saved) {
		return aside(kind).flatMap(aside -> Mono.from(aside.deleteOne(new BsonDocument("_id", key(erase, saved)))))
			.then();
	}

	@Override
	public Mono<Long> countAside(String erase, Kind kind) {
		return aside(kind).flatMap(aside -> Mono.from(aside.countDocuments(of(erase))));
	}

	@Override
	public Mono<Void> deleteAside(String erase, Kind kind) {
		return aside(kind).flatMap(aside -> Mono.from(aside.deleteMany(of(erase)))).then();
	}

	private static BsonDocument key(String erase, Saved saved) {
		return new BsonDocument("erase", new BsonString(erase)).append("id", (BsonValue) saved.id());
	}

	/** A range over the whole {@code _id}, which its index answers without reading the photos. */
	private static BsonDocument of(String erase) {
		return new BsonDocument("_id",
				new BsonDocument("$gt", new BsonDocument("erase", new BsonString(erase))).append("$lt",
						new BsonDocument("erase", new BsonString(erase)).append("id", new BsonMaxKey())));
	}

	private static BsonDocument unchanged(Saved saved) {
		return new BsonDocument("_id", (BsonValue) saved.id()).append("$expr", new BsonDocument("$eq",
				new BsonArray(List.of(new BsonString("$$ROOT"), new BsonDocument("$literal", document(saved))))));
	}

	private static BsonDocument document(Saved saved) {
		return (BsonDocument) saved.document();
	}

	private static Saved saved(Kind kind, BsonDocument document) {
		Instant savedAt = kind.savedAt()
			.stream()
			.map(document::get)
			.filter(BsonDateTime.class::isInstance)
			.map(time -> Instant.ofEpochMilli(time.asDateTime().getValue()))
			.findFirst()
			.orElse(null);
		return new Saved(document.get("_id"), savedAt, document);
	}

	private Mono<MongoCollection<BsonDocument>> live(Kind kind) {
		return raw(kind.collection());
	}

	private Mono<MongoCollection<BsonDocument>> aside(Kind kind) {
		return raw(PREFIX + kind.collection());
	}

	@SuppressWarnings("unchecked")
	private Mono<MongoCollection<BsonDocument>> raw(String collection) {
		return this.mongo.getCollection(collection)
			.map(found -> (MongoCollection<BsonDocument>) (MongoCollection<?>) found
				.withDocumentClass(RawBsonDocument.class));
	}

}
