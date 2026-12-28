package app.topend.api.wearable.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.domain.SyncState;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import app.topend.api.wearable.domain.SyncState.Trouble;
import app.topend.api.wearable.domain.WatchKey;
import app.topend.api.wearable.domain.WatchKind;
import com.mongodb.client.model.Filters;
import com.mongodb.client.model.UpdateOptions;
import com.mongodb.client.model.Updates;
import org.bson.Document;
import org.bson.conversions.Bson;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/**
 * {@code wearable_sync} holds one document with the key and the state. It belongs to no record kind,
 * so the export cannot reach the key (R111). The template writes the values of an update to its debug
 * log, so the collection is used directly.
 */
@Component
public class MongoSyncStateStore implements SyncStateStore {

	public static final String COLLECTION = "wearable_sync";

	static final String ID = "garmin";

	private final ReactiveMongoTemplate mongo;

	public MongoSyncStateStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	@Override
	public Mono<SyncState> state() {
		return document().map(MongoSyncStateStore::state).defaultIfEmpty(SyncState.NEVER_CONNECTED);
	}

	@Override
	public Mono<WatchKey> key() {
		return document().mapNotNull(found -> found.getString("key")).map(WatchKey::new);
	}

	private Mono<Document> document() {
		return this.mongo.execute(COLLECTION, states -> states.find(Filters.eq("_id", ID))).next();
	}

	static SyncState state(Document found) {
		return new SyncState(found.getString("key") != null, day(found, "lastDay"), day(found, "firstDay"),
				named(StoppedBy.class, found.getString("stoppedBy")), named(Trouble.class, found.getString("trouble")),
				found.getList("missing", String.class, List.of())
					.stream()
					.map(WatchKind::valueOf)
					.collect(Collectors.toSet()),
				instant(found, "againAt"), instant(found, "lastSyncAt"), day(found, "morningOf"));
	}

	private static LocalDate day(Document found, String field) {
		String day = found.getString(field);
		return day == null ? null : LocalDate.parse(day);
	}

	private static Instant instant(Document found, String field) {
		Date date = found.getDate(field);
		return date == null ? null : date.toInstant();
	}

	private static <E extends Enum<E>> E named(Class<E> type, String name) {
		return name == null ? null : Enum.valueOf(type, name);
	}

	@Override
	public Mono<Void> connect(WatchKey key, LocalDate lastDay, LocalDate firstDay) {
		return change(Stream.of(key(key, lastDay), started(firstDay), noTrouble()));
	}

	@Override
	public Mono<Void> replaceKey(WatchKey key, LocalDate lastDay) {
		return change(Stream.of(key(key, lastDay), noTrouble()));
	}

	@Override
	public Mono<Void> start(LocalDate firstDay) {
		return change(Stream.of(started(firstDay)));
	}

	@Override
	public Mono<Void> deleteKey() {
		return change(Stream.of(noKey(), noTrouble()));
	}

	@Override
	public Mono<Void> stop(StoppedBy why, boolean deleteKey) {
		List<Bson> stopped = List.of(Updates.set("stoppedBy", why.name()));
		return change(deleteKey ? Stream.of(stopped, noKey(), noTrouble()) : Stream.of(stopped, noTrouble()));
	}

	@Override
	public Mono<Void> ended(SyncState.End end) {
		List<Bson> changes = new ArrayList<>();
		changes.add(end.trouble() == null ? Updates.unset("trouble") : Updates.set("trouble", end.trouble().name()));
		changes.add(end.missing().isEmpty() ? Updates.unset("missing")
				: Updates.set("missing", end.missing().stream().sorted().map(WatchKind::name).toList()));
		changes.add(end.againAt() == null ? Updates.unset("againAt")
				: Updates.set("againAt", Date.from(end.againAt())));
		if (end.workedAt() != null) {
			changes.add(Updates.set("lastSyncAt", Date.from(end.workedAt())));
		}
		if (end.morningOf() != null) {
			changes.add(Updates.set("morningOf", end.morningOf().toString()));
		}
		return change(Stream.of(changes));
	}

	private static List<Bson> key(WatchKey key, LocalDate lastDay) {
		return List.of(Updates.set("key", key.value()), Updates.set("lastDay", lastDay.toString()));
	}

	private static List<Bson> noKey() {
		return List.of(Updates.unset("key"), Updates.unset("lastDay"));
	}

	private static List<Bson> started(LocalDate firstDay) {
		return List.of(Updates.set("firstDay", firstDay.toString()), Updates.unset("stoppedBy"));
	}

	private static List<Bson> noTrouble() {
		return List.of(Updates.unset("trouble"), Updates.unset("missing"), Updates.unset("againAt"));
	}

	private Mono<Void> change(Stream<List<Bson>> changes) {
		Bson update = Updates.combine(changes.flatMap(List::stream).toList());
		return this.mongo
			.execute(COLLECTION,
					states -> states.updateOne(Filters.eq("_id", ID), update, new UpdateOptions().upsert(true)))
			.then();
	}

}
