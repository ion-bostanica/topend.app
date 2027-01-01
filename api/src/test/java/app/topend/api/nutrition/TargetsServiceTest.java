package app.topend.api.nutrition;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.application.port.out.BodyWeightPort;
import app.topend.api.nutrition.application.port.out.PlannedDayTypePort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.SettingsStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetEngine;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.nutrition.domain.weight.WeighIn;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

/** The targets of a range, read from in-memory stores (R80). */
class TargetsServiceTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 30);

	static final LocalDate FROM = TODAY.minusDays(365);

	static final Instant NOW = Instant.parse("2026-12-30T12:00:00Z");

	private final List<String> reads = new ArrayList<>();

	private final InMemoryProfileStore profiles = new InMemoryProfileStore();

	private final InMemorySettingsStore settings = new InMemorySettingsStore() {

		@Override
		public Flux<TargetSettings> history() {
			return super.history().doOnSubscribe(read -> TargetsServiceTest.this.reads.add("settings"));
		}

	};

	private final InMemoryWeighInStore weighIns = new InMemoryWeighInStore() {

		@Override
		public Flux<WeighIn> all() {
			return super.all().doOnSubscribe(read -> TargetsServiceTest.this.reads.add("weighIns"));
		}

	};

	private Map<LocalDate, DayTarget.Recorded> recorded = Map.of(TODAY.minusDays(40),
			new DayTarget.Recorded(910, true));

	private final ActivityEnergyPort activities = (from, to) -> Mono.fromSupplier(() -> this.recorded)
		.doOnSubscribe(read -> this.reads.add("recorded"));

	private Map<LocalDate, DayType> planned = Map.of();

	private final PlannedDayTypePort plans = (from, to) -> Mono.fromSupplier(() -> this.planned)
		.doOnSubscribe(read -> this.reads.add("planned " + from + " to " + to));

	private final TargetsService service = new TargetsService(this.profiles, this.settings,
			new SavedBodyWeight(this.weighIns, this.profiles), this.activities, this.plans,
			Clock.fixed(NOW, ZoneOffset.UTC));

	private void typed(String id, double kg, LocalDate date, int savedDay) {
		this.profiles.versions.add(new Profile(id, 180, LocalDate.of(1996, 6, 1), Profile.Sex.male, kg, date, "UTC",
				"owner-sub", FROM.plusDays(savedDay).atTime(9, 0).toInstant(ZoneOffset.UTC)));
	}

	private void settingsOf(String id, int day, GoalPhase phase) {
		TargetSettings before = this.settings.versions.isEmpty() ? TargetSettings.DEFAULTS
				: this.settings.versions.getLast();
		LocalDate date = FROM.plusDays(day);
		this.settings.versions.add(before.apply(
				new TargetSettings.Change(null, null, null, null, null, phase, null, null), id, date, "owner-sub",
				date.atTime(10, 0).toInstant(ZoneOffset.UTC)));
	}

	/** How the weight of a day was found while it was only a field of the profile. */
	private DayTarget.BodyWeight asBefore(LocalDate date) {
		List<Profile> versions = this.profiles.versions;
		Profile profile = versions.stream()
			.filter(version -> !version.weightDate().isAfter(date))
			.max(Comparator.comparing(Profile::weightDate).thenComparing(Profile::savedAt))
			.or(() -> versions.stream().min(Comparator.comparing(Profile::weightDate)))
			.orElseThrow();
		return new DayTarget.BodyWeight(profile.weightKg(), profile.weightDate());
	}

	private void aYearOfTypedWeights() {
		typed("p-1", 84, FROM.plusDays(30), 30);
		typed("p-2", 83.2, FROM.plusDays(30), 31);
		typed("p-3", 81, FROM.plusDays(200), 201);
		typed("p-4", 82, FROM.plusDays(120), 202);
		typed("p-5", 80.4, FROM.plusDays(200), 203);
		typed("p-6", 79.5, FROM.plusDays(340), 340);
		settingsOf("s-1", 60, GoalPhase.loseFat);
		settingsOf("s-2", 250, GoalPhase.staySteady);
		settingsOf("s-3", 250, GoalPhase.getStronger);
	}

	@Test
	void theTargetsOfAYearOfTypedWeightsAreTheOnesFromBeforeTheWeighIns() {
		aYearOfTypedWeights();

		List<DayTarget> days = this.service.targets(FROM, TODAY).block();

		Profile latest = this.profiles.versions.getLast();
		assertThat(days).isEqualTo(FROM.datesUntil(TODAY.plusDays(1))
			.map(date -> TargetEngine.target(date, latest,
					this.settings.versions.stream()
						.filter(version -> !version.effectiveFrom().isAfter(date))
						.reduce((earlier, later) -> later)
						.orElse(TargetSettings.DEFAULTS),
					asBefore(date), this.recorded.getOrDefault(date, DayTarget.Recorded.NOTHING), Optional.empty()))
			.toList());
		assertThat(days.stream().collect(Collectors.groupingBy(DayTarget::weightKg, Collectors.counting())))
			.isEqualTo(Map.of(84.0, 30L, 83.2, 90L, 82.0, 80L, 80.4, 140L, 79.5, 26L));
		assertThat(days).extracting(DayTarget::dayTypeSource).containsOnly(DayTarget.DayTypeSource.settings);
		assertThat(List.of(days.stream().mapToLong(DayTarget::kcal).sum(),
				days.stream().mapToLong(DayTarget::proteinG).sum(), days.stream().mapToLong(DayTarget::fatG).sum(),
				days.stream().mapToLong(DayTarget::carbsG).sum()))
			.containsExactly(874074L, 54692L, 27318L, 102404L);
	}

	@Test
	void aYearAsksWeighInsSettingsRecordedEnergyAndPlansOnceEach() {
		aYearOfTypedWeights();

		assertThat(this.service.targets(FROM, TODAY).block()).hasSize(366);

		assertThat(this.reads).containsExactlyInAnyOrder("weighIns", "settings", "recorded",
				"planned 2025-12-30 to 2026-12-30");
	}

	@Test
	void aPlannedDayUsesItsTypeAndEveryOtherDayTheWeekInTheSettings() {
		typed("p-1", 80, FROM, 0);
		LocalDate monday = LocalDate.of(2026, 12, 21);
		List<DayTarget> before = this.service.targets(monday, monday.plusDays(6)).block();
		this.planned = Map.of(monday, DayType.rest, monday.plusDays(1), DayType.hard, monday.plusDays(2), DayType.easy);

		List<DayTarget> days = this.service.targets(monday, monday.plusDays(6)).block();

		assertThat(days.subList(0, 3)).extracting(DayTarget::dayType, DayTarget::dayTypeSource,
				DayTarget::plannedActivityKcal, DayTarget::proteinG, DayTarget::fatG)
			.containsExactly(tuple(DayType.rest, DayTarget.DayTypeSource.plan, 0L, 128L, 64L),
					tuple(DayType.hard, DayTarget.DayTypeSource.plan, 600L, 160L, 80L),
					tuple(DayType.easy, DayTarget.DayTypeSource.plan, 300L, 144L, 72L));
		assertThat(days.subList(3, 7)).isEqualTo(before.subList(3, 7))
			.extracting(DayTarget::dayType, DayTarget::dayTypeSource)
			.containsExactly(tuple(DayType.easy, DayTarget.DayTypeSource.settings),
					tuple(DayType.rest, DayTarget.DayTypeSource.settings),
					tuple(DayType.hard, DayTarget.DayTypeSource.settings),
					tuple(DayType.rest, DayTarget.DayTypeSource.settings));
	}

	@ParameterizedTest
	@CsvSource({ "299, false, planned, 300", "300, false, recorded, 300", "120, true, recorded, 120",
			"0, true, planned, 300" })
	void recordedEnergyCountsBesideAPlannedDayTypeAsBesideTheSettings(double kcal, boolean complete,
			DayTarget.ActivityEnergy.Source source, long counted) {
		typed("p-1", 80, FROM, 0);
		LocalDate monday = LocalDate.of(2026, 12, 21);
		this.planned = Map.of(monday, DayType.easy);
		this.recorded = Map.of(monday, new DayTarget.Recorded(kcal, complete));

		assertThat(this.service.targets(monday, monday).block()).singleElement().satisfies(day -> {
			assertThat(day.dayTypeSource()).isEqualTo(DayTarget.DayTypeSource.plan);
			assertThat(day.activitySource()).isEqualTo(source);
			assertThat(day.activityKcal()).isEqualTo(counted);
			assertThat(day.plannedActivityKcal()).isEqualTo(300);
		});
	}

	@Test
	void theServiceAsksTheBeanThatFillsThePort() {
		typed("p-1", 80, FROM, 0);
		this.planned = Map.of(TODAY, DayType.easy);

		new ApplicationContextRunner().withBean(ProfileStore.class, () -> this.profiles)
			.withBean(SettingsStore.class, () -> this.settings)
			.withBean(BodyWeightPort.class, () -> new SavedBodyWeight(this.weighIns, this.profiles))
			.withBean(ActivityEnergyPort.class, () -> this.activities)
			.withBean(PlannedDayTypePort.class, () -> this.plans)
			.withBean(TargetsService.class)
			.run(context -> assertThat(context.getBean(TargetsService.class).targets(FROM, TODAY).block()).hasSize(366)
				.extracting(DayTarget::dayTypeSource)
				.containsOnlyOnce(DayTarget.DayTypeSource.plan)
				.endsWith(DayTarget.DayTypeSource.plan));
	}

}
