package app.topend.api.wearable.application;

import java.util.Set;

import app.topend.api.wearable.InMemoryWatch;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;

class SyncTest extends SyncScenarios {

	private InMemoryWatch watch;

	@Override
	protected void empty() {
		this.watch = new InMemoryWatch();
	}

	@Override
	protected WatchDayStore dayStore() {
		return this.watch.dayStore;
	}

	@Override
	protected ActivityStore activityStore() {
		return this.watch.activityStore;
	}

	@Override
	protected SyncStateStore stateStore() {
		return this.watch.stateStore;
	}

	@Override
	protected Set<String> activityIds() {
		return Set.copyOf(this.watch.activities.keySet());
	}

}
