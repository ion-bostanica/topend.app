package app.topend.api.nutrition.adapter.out.mongo;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import app.topend.api.MongoContainerConfig;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.FastingWindow;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import com.mongodb.reactivestreams.client.MongoClient;
import com.mongodb.reactivestreams.client.MongoClients;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.mongodb.test.autoconfigure.DataMongoTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.testcontainers.containers.GenericContainer;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

@DataMongoTest
@Import({ MongoContainerConfig.class, MongoSettingsStore.class, MongoProfileStore.class, MongoWeighInStore.class,
		SavedBodyWeight.class })
class MongoSettingsStoreTest {

	static final LocalDate MONDAY = LocalDate.of(2026, 12, 21);

	static final Instant MONDAY_LATE = Instant.parse("2026-12-21T22:30:00Z");

	static final ActivityEnergyPort NOTHING_RECORDED = (from, to) -> Mono.just(Map.of());

	@Autowired
	MongoSettingsStore settings;

	@Autowired
	MongoProfileStore profiles;

	@Autowired
	SavedBodyWeight weights;

	@Autowired
	ReactiveMongoTemplate mongo;

	@Autowired
	GenericContainer<?> mongoContainer;

	@BeforeEach
	void empty() {
		this.mongo.dropCollection(MongoSettingsStore.VERSIONS).block();
		this.mongo.dropCollection(MongoProfileStore.VERSIONS).block();
	}

	TargetsService service(Instant now, ActivityEnergyPort activity) {
		return new TargetsService(this.profiles, this.settings, this.weights, activity,
				PlannedDayTypePort.NOTHING_PLANNED, Clock.fixed(now, ZoneOffset.UTC));
	}

	static TargetsUseCase.ProfileInput ae13Profile(String zone, double weightKg, LocalDate weightDate) {
		return new TargetsUseCase.ProfileInput(180.0, MONDAY.minusYears(30).minusDays(7), Profile.Sex.male, weightKg,
				weightDate, zone);
	}

	@Test
	void settingsChangedTodayLeaveYesterdaysTargetOnTheOldFactors() {
		Instant sunday = MONDAY_LATE.minusSeconds(86_400);
		TargetsService onSunday = service(sunday, NOTHING_RECORDED);
		onSunday.saveProfile(ae13Profile("Europe/London", 80, null), "owner-sub").block();
		onSunday.saveSettings(new TargetSettings.Change(1.3, null, null, null, null, null, null, null), "owner-sub")
			.block();

		TargetsService onMonday = service(MONDAY_LATE, NOTHING_RECORDED);
		TargetsUseCase.Settings saved = onMonday
			.saveSettings(new TargetSettings.Change(null, null, null, null, null, GoalPhase.getStronger, null,
					List.of(new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36))), "owner-sub")
			.block();

		assertThat(saved.defaults()).containsExactly("hard", "easy", "rest", "week", "phaseShares");
		List<DayTarget> days = onMonday.targets(MONDAY.minusDays(2), MONDAY).block();
		assertThat(days).extracting(DayTarget::goalPhase)
			.containsExactly(GoalPhase.staySteady, GoalPhase.staySteady, GoalPhase.getStronger);
		assertThat(days.get(0).kcal()).isEqualTo(2736);
		assertThat(days.get(1).kcal()).isEqualTo(Math.round(1780 * 1.3));
		assertThat(days.get(2).kcal()).isEqualTo(Math.round((1780 * 1.3 + 600) * 1.1));
		assertThat(days).extracting(DayTarget::fast).containsExactly(false, false, true);
		assertThat(days.get(2).weightKg()).isEqualTo(80);
		assertThat(days.get(2).weightDate()).isEqualTo(MONDAY.minusDays(1));

		try (MongoClient client = MongoClients.create(MongoContainerConfig.uri(this.mongoContainer))) {
			ReactiveMongoTemplate fresh = new ReactiveMongoTemplate(client, "topend-test");
			List<TargetSettings> history = new MongoSettingsStore(fresh).history().collectList().block();
			assertThat(history).extracting(TargetSettings::savedAt).containsExactly(sunday, MONDAY_LATE);
			assertThat(history).extracting(TargetSettings::author).containsOnly("owner-sub");
			assertThat(history).extracting(TargetSettings::effectiveFrom)
				.containsExactly(MONDAY.minusDays(1), MONDAY);
			assertThat(history.get(1).fastingWindows())
				.containsExactly(new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36));
			assertThat(history.get(1).edited()).contains("dailyLivingFactor", "goalPhase", "fastingWindows");
			assertThat(new MongoProfileStore(fresh).latest().block().birthDate())
				.isEqualTo(MONDAY.minusYears(30).minusDays(7));
		}
	}

	@Test
	void theEffectiveDateIsTheLocalDateInTheProfilesZone() {
		TargetsService service = service(MONDAY_LATE, NOTHING_RECORDED);
		service.saveProfile(ae13Profile("Asia/Tokyo", 80, null), "owner-sub").block();

		TargetsUseCase.Settings saved = service
			.saveSettings(new TargetSettings.Change(1.5, null, null, null, null, null, null, null), "owner-sub")
			.block();

		assertThat(saved.current().effectiveFrom()).isEqualTo(MONDAY.plusDays(1));
		assertThat(TargetSettings.inEffectOn(MONDAY, this.settings.history().collectList().block()))
			.isEqualTo(TargetSettings.DEFAULTS);
	}

	@Test
	void aRecordedActivityReplacesThePlannedEstimate() {
		ActivityEnergyPort recorded = (from, to) -> Mono
			.just(Map.of(MONDAY, new DayTarget.Recorded(950, true)));
		TargetsService service = service(MONDAY_LATE, recorded);
		service.saveProfile(ae13Profile("UTC", 80, null), "owner-sub").block();

		DayTarget monday = service.targets(MONDAY, MONDAY).block().get(0);

		assertThat(monday.activityKcal()).isEqualTo(950);
		assertThat(monday.activitySource()).isEqualTo(DayTarget.ActivityEnergy.Source.recorded);
		assertThat(monday.kcal()).isEqualTo(2136 + 950);
	}

	@Test
	void eachTargetUsesTheWeightInEffectOnItsDate() {
		TargetsService service = service(MONDAY_LATE, NOTHING_RECORDED);
		service.saveProfile(ae13Profile("UTC", 80, MONDAY.minusDays(7)), "owner-sub").block();
		service.saveProfile(ae13Profile("UTC", 78, null), "owner-sub").block();

		List<DayTarget> days = service.targets(MONDAY.minusDays(1), MONDAY).block();

		assertThat(days.get(0).weightKg()).isEqualTo(80);
		assertThat(days.get(0).weightDate()).isEqualTo(MONDAY.minusDays(7));
		assertThat(days.get(1).weightKg()).isEqualTo(78);
		assertThat(days.get(1).weightDate()).isEqualTo(MONDAY);
		assertThat(this.profiles.history().count().block()).isEqualTo(2);
	}

	@Test
	void exportGivesEveryVersionAndEraseRemovesOnlyItsOwnKind() {
		TargetsService service = service(MONDAY_LATE, NOTHING_RECORDED);
		service.saveProfile(ae13Profile("UTC", 80, null), "owner-sub").block();
		service.saveProfile(ae13Profile("UTC", 78, null), "owner-sub").block();
		service.saveSettings(new TargetSettings.Change(1.3, null, null, null, null, null, null, null), "owner-sub")
			.block();
		Records.Kind profile = this.profiles.kinds().get(0);
		Records.Kind versions = this.settings.kinds().get(0);

		assertThat(this.profiles.kinds()).extracting(Records.Kind::name).containsExactly("profile");
		assertThat(this.settings.kinds()).extracting(Records.Kind::name).containsExactly("settings");
		assertThat(profile.all().cast(Profile.class).map(Profile::weightKg).collectList().block())
			.containsExactlyInAnyOrder(80.0, 78.0);
		assertThat(versions.all().cast(TargetSettings.class).map(TargetSettings::dailyLivingFactor).collectList().block())
			.containsExactly(1.3);

		assertThat(versions.erase().block()).isEqualTo(1);
		assertThat(this.settings.history().collectList().block()).isEmpty();
		assertThat(this.profiles.history().count().block()).isEqualTo(2);

		assertThat(profile.erase().block()).isEqualTo(2);
		assertThat(this.profiles.latest().blockOptional()).isEmpty();
		assertThat(profile.erase().block()).isZero();
	}

	@Test
	void liveSaysWhetherThereIsBodyDataOrAChangedSetting() {
		assertThat(this.profiles.live().block()).isEqualTo(Records.Live.NOTHING);
		assertThat(this.settings.live().block()).isEqualTo(Records.Live.NOTHING);
		TargetsService service = service(MONDAY_LATE, NOTHING_RECORDED);
		service.saveProfile(ae13Profile("UTC", 80, null), "owner-sub").block();
		service.saveSettings(new TargetSettings.Change(1.3, null, null, null, null, null, null, null), "owner-sub")
			.block();

		assertThat(this.profiles.live().block()).isEqualTo(Records.Live.ofBodyData(true));
		assertThat(this.settings.live().block()).isEqualTo(Records.Live.ofBodyData(true));
	}

}
