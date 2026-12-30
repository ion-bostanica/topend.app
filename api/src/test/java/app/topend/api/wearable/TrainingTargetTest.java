package app.topend.api.wearable;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import app.topend.api.nutrition.InMemoryWeighInStore;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.SyncStateStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import org.junit.jupiter.api.Test;
import org.mockito.AdditionalAnswers;
import org.mockito.Mockito;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

class TrainingTargetTest extends TrainingTargetScenarios {

	private final InMemoryWatch watch = new InMemoryWatch();

	private final WatchDayStore days = Mockito.mock(WatchDayStore.class,
			AdditionalAnswers.delegatesTo(this.watch.dayStore));

	private final ActivityStore activities = Mockito.mock(ActivityStore.class,
			AdditionalAnswers.delegatesTo(this.watch.activityStore));

	private final List<Profile> profiles = new ArrayList<>();

	private final List<TargetSettings> settings = new ArrayList<>();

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
		return this.watch.stateStore;
	}

	@Override
	protected void empty() {
	}

	@Override
	protected ProfileStore profileStore() {
		return new ProfileStore() {

			@Override
			public Mono<Profile> save(Profile profile) {
				TrainingTargetTest.this.profiles.add(profile);
				return Mono.just(profile);
			}

			@Override
			public Mono<Profile> latest() {
				return history().takeLast(1).next();
			}

			@Override
			public Flux<Profile> history() {
				return Flux.fromIterable(TrainingTargetTest.this.profiles);
			}

		};
	}

	@Override
	protected SettingsStore settingsStore() {
		return new SettingsStore() {

			@Override
			public Mono<TargetSettings> save(TargetSettings version) {
				TrainingTargetTest.this.settings.add(version);
				return Mono.just(version);
			}

			@Override
			public Mono<TargetSettings> latest() {
				return history().takeLast(1).next();
			}

			@Override
			public Flux<TargetSettings> history() {
				return Flux.fromIterable(TrainingTargetTest.this.settings);
			}

		};
	}

	@Override
	protected WeighInStore weighInStore() {
		return new InMemoryWeighInStore();
	}

	@Test
	void aYearAsksTheStoresOfTheWatchOnceEach() {
		LocalDate from = TODAY.minusDays(365);

		assertThat(answer(from, TODAY)).hasSize(366);

		Mockito.verify(this.days).between(from, TODAY);
		Mockito.verify(this.activities).between(from, TODAY);
		Mockito.verifyNoMoreInteractions(this.days, this.activities);
	}

}
