package app.topend.api.wearable.application;

import java.util.Set;
import java.util.stream.Collectors;

import app.topend.api.MongoContainerConfig;
import app.topend.api.wearable.adapter.out.mongo.MongoActivityStore;
import app.topend.api.wearable.adapter.out.mongo.MongoSyncStateStore;
import app.topend.api.wearable.adapter.out.mongo.MongoWatchDayStore;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import org.bson.Document;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

/** The same sync over a real database. */
@DataMongoTest
@Import({ MongoContainerConfig.class, MongoWatchDayStore.class, MongoActivityStore.class, MongoSyncStateStore.class })
class MongoSyncTest extends SyncScenarios {

	@Autowired
	MongoWatchDayStore days;

	@Autowired
	MongoActivityStore activities;

	@Autowired
	MongoSyncStateStore states;

	@Autowired
	ReactiveMongoTemplate mongo;

	@Override
	protected void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.concatMap(name -> this.mongo.remove(new Query(), name))
			.blockLast();
	}

	@Override
	protected WatchDayStore dayStore() {
		return this.days;
	}

	@Override
	protected ActivityStore activityStore() {
		return this.activities;
	}

	@Override
	protected SyncStateStore stateStore() {
		return this.states;
	}

	@Override
	protected Set<String> activityIds() {
		return this.mongo.findAll(Document.class, "wearable_activities")
			.map(found -> found.getString("_id"))
			.collect(Collectors.toSet())
			.block();
	}

}
