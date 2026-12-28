package app.topend.api.wearable;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.wearable.adapter.in.erase.SyncEraseSteps;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.SyncState.StoppedBy;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class WatchRecordsTest extends WatchRecordsScenarios {

	private final InMemoryWatch watch = new InMemoryWatch();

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
	protected Map<String, LocalDate> activityDays() {
		return this.watch.activities.values()
			.stream()
			.collect(Collectors.toMap(saved -> saved.activity().id(), saved -> saved.activity().day()));
	}

	@Test
	void theStepsOfAnEraseStopTheSyncAndOnlyEverythingDeletesTheKey() {
		SyncEraseSteps steps = new SyncEraseSteps(this.sync);
		assertThat(steps.part()).isEqualTo(Part.sleep);

		steps.beforeErase(Part.sleep).block();
		assertThat(this.sync.state().block().stoppedBy()).isEqualTo(StoppedBy.erase);
		assertThat(this.sync.state().block().connected()).isTrue();

		steps.beforeErase(Part.all).block();
		assertThat(this.sync.state().block().stoppedBy()).isEqualTo(StoppedBy.erase);
		assertThat(this.sync.state().block().connected()).isFalse();
	}

	@Test
	void afterAnUndoOnlyTheDaysSavedSinceTheEraseAreOpen() {
		saveThreeDays();
		this.now = START.plusSeconds(60);
		save(YESTERDAY, TODAY, reading(List.of(day(YESTERDAY, 75), day(TODAY, 80)), List.of()));

		new SyncEraseSteps(this.sync).afterUndo(START).block();

		assertThat(this.records.incomplete().collectList().block()).containsExactly(TODAY, YESTERDAY);
	}

}
