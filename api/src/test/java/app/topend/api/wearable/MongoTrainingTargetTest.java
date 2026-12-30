package app.topend.api.wearable;

import java.time.Clock;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.adapter.out.backup.MarkerBackupEraser;
import app.topend.api.data.adapter.out.mongo.MongoEraseLedger;
import app.topend.api.data.adapter.out.mongo.MongoErasedRecords;
import app.topend.api.data.application.EraseService;
import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.in.EraseUseCase;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.adapter.out.mongo.MongoProfileStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoSettingsStore;
import app.topend.api.nutrition.adapter.out.mongo.MongoWeighInStore;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.wearable.adapter.in.erase.SyncEraseSteps;
import app.topend.api.wearable.adapter.out.mongo.MongoActivityStore;
import app.topend.api.wearable.adapter.out.mongo.MongoSyncStateStore;
import app.topend.api.wearable.adapter.out.mongo.MongoWatchDayStore;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Query;

import static org.assertj.core.api.Assertions.assertThat;

@DataMongoTest
@Import({ MongoContainerConfig.class, MongoWatchDayStore.class, MongoActivityStore.class, MongoSyncStateStore.class,
		MongoProfileStore.class, MongoSettingsStore.class, MongoWeighInStore.class, MongoEraseLedger.class,
		MongoErasedRecords.class })
class MongoTrainingTargetTest extends TrainingTargetScenarios {

	@Autowired
	MongoWatchDayStore days;

	@Autowired
	MongoActivityStore activities;

	@Autowired
	MongoSyncStateStore state;

	@Autowired
	MongoProfileStore profiles;

	@Autowired
	MongoSettingsStore settings;

	@Autowired
	MongoWeighInStore weighIns;

	@Autowired
	List<Records> stores;

	@Autowired
	MongoEraseLedger ledger;

	@Autowired
	MongoErasedRecords erased;

	@Autowired
	ReactiveMongoTemplate mongo;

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
		return this.state;
	}

	@Override
	protected ProfileStore profileStore() {
		return this.profiles;
	}

	@Override
	protected SettingsStore settingsStore() {
		return this.settings;
	}

	@Override
	protected WeighInStore weighInStore() {
		return this.weighIns;
	}

	@Override
	protected void empty() {
		this.mongo.getCollectionNames()
			.filter(name -> !name.startsWith("system."))
			.concatMap(name -> this.mongo.remove(new Query(), name))
			.blockLast();
	}

	@Test
	void anEraseOfSleepAndTrainingBringsThePlanBackAndItsUndoTheRecording() {
		connect();
		fetched(BEFORE, TODAY, TODAY, activity("1", BEFORE, 700, 50), activity("2", YESTERDAY, 300, 40));
		EraseService erases = new EraseService(this.stores, List.of(new SyncEraseSteps(this.sync)), this.ledger,
				this.erased, new MarkerBackupEraser(""), Clock.fixed(NOW.plusSeconds(60), ZoneOffset.UTC),
				Duration.ofSeconds(20));

		String erase = erases.erase(Part.sleep, "owner-sub").block().erase().id();
		assertTarget(BEFORE, 500, "planned", 500, 0, false);
		assertTarget(YESTERDAY, 500, "planned", 500, 0, false);

		assertThat(erases.undo(erase).block()).isEqualTo(EraseUseCase.Progress.done);
		assertTarget(BEFORE, 650, "recorded", 500, 650, true);
		assertTarget(YESTERDAY, 260, "recorded", 500, 260, true);
	}

}
