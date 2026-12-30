package app.topend.api.nutrition;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import app.topend.api.nutrition.adapter.out.mongo.SavedBodyWeight;
import app.topend.api.nutrition.application.TargetsService;
import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetEngine;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.nutrition.domain.weight.WeighIn;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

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

	private final Map<LocalDate, DayTarget.Recorded> recorded = Map.of(TODAY.minusDays(40),
			new DayTarget.Recorded(910, true));

	private final ActivityEnergyPort activities = (from, to) -> Mono.just(this.recorded)
		.doOnSubscribe(read -> this.reads.add("recorded"));

	private final TargetsService service = new TargetsService(this.profiles, this.settings,
			new SavedBodyWeight(this.weighIns, this.profiles), this.activities, Clock.fixed(NOW, ZoneOffset.UTC));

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
					asBefore(date), this.recorded.getOrDefault(date, DayTarget.Recorded.NOTHING)))
			.toList());
		assertThat(days.stream().collect(Collectors.groupingBy(DayTarget::weightKg, Collectors.counting())))
			.isEqualTo(Map.of(84.0, 30L, 83.2, 90L, 82.0, 80L, 80.4, 140L, 79.5, 26L));
	}

	@Test
	void aYearAsksWeighInsSettingsAndRecordedEnergyOnceEach() {
		aYearOfTypedWeights();

		assertThat(this.service.targets(FROM, TODAY).block()).hasSize(366);

		assertThat(this.reads).containsExactlyInAnyOrder("weighIns", "settings", "recorded");
	}

}
