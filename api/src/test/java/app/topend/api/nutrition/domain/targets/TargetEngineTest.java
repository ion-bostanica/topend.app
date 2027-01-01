package app.topend.api.nutrition.domain.targets;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class TargetEngineTest {

	static final LocalDate MONDAY = LocalDate.of(2026, 12, 21);

	static final Instant NOW = Instant.parse("2026-12-21T09:00:00Z");

	static Profile profile(Profile.Sex sex) {
		return new Profile("p-1", 180, MONDAY.minusYears(30), sex, 80, MONDAY, "Europe/London", "owner-sub", NOW);
	}

	static DayTarget.BodyWeight weight(double kg) {
		return new DayTarget.BodyWeight(kg, MONDAY);
	}

	@Test
	void ae13ThirtyYearOldManOnAHardStaySteadyDayWithDefaults() {
		TargetSettings settings = TargetSettings.DEFAULTS;
		assertThat(settings.dayTypeOn(MONDAY)).isEqualTo(DayType.hard);
		assertThat(settings.goalPhase()).isEqualTo(GoalPhase.staySteady);

		DayTarget target = TargetEngine.target(MONDAY, profile(Profile.Sex.male), settings, weight(80),
				DayTarget.Recorded.NOTHING, Optional.empty());

		assertThat(target.restingKcal()).isEqualTo(1780);
		assertThat(target.activityKcal()).isEqualTo(600);
		assertThat(target.activitySource()).isEqualTo(DayTarget.ActivityEnergy.Source.planned);
		assertThat(target.kcal()).isEqualTo(2736);
		assertThat(target.proteinG()).isEqualTo(160);
		assertThat(target.fatG()).isEqualTo(80);
		assertThat(target.carbsG()).isEqualTo(344);
		assertThat(target.weightKg()).isEqualTo(80);
		assertThat(target.weightDate()).isEqualTo(MONDAY);
		assertThat(target.fast()).isFalse();
	}

	@Test
	void defaultsAreThePlansValues() {
		TargetSettings defaults = TargetSettings.DEFAULTS;

		assertThat(defaults.dailyLivingFactor()).isEqualTo(1.2);
		assertThat(defaults.hard()).isEqualTo(new TargetSettings.DayFactors(600, 2.0, 1.0));
		assertThat(defaults.easy()).isEqualTo(new TargetSettings.DayFactors(300, 1.8, 0.9));
		assertThat(defaults.rest()).isEqualTo(new TargetSettings.DayFactors(0, 1.6, 0.8));
		assertThat(defaults.phaseShares()).isEqualTo(new TargetSettings.PhaseShares(-0.15, 0.10, 0));
	}

	@Test
	void ageIsTakenOnTheDate() {
		Profile turning = new Profile("p-1", 180, MONDAY.plusDays(1).minusYears(31), Profile.Sex.male, 80, MONDAY,
				"UTC", "owner-sub", NOW);

		assertThat(TargetEngine.restingKcal(turning, 80, MONDAY)).isEqualTo(1780);
		assertThat(TargetEngine.restingKcal(turning, 80, MONDAY.plusDays(1))).isEqualTo(1775);
	}

	@Test
	void aWomanUsesMinus161() {
		assertThat(TargetEngine.restingKcal(profile(Profile.Sex.female), 80, MONDAY)).isEqualTo(1780 - 5 - 161);
	}

	@Test
	void goalPhaseTakesItsShareOfEnergy() {
		TargetSettings losing = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(null, null, null, null, null, GoalPhase.loseFat, null, null), "s-1", MONDAY,
				"owner-sub", NOW);

		DayTarget target = TargetEngine.target(MONDAY, profile(Profile.Sex.male), losing, weight(80),
				DayTarget.Recorded.NOTHING, Optional.empty());

		assertThat(target.kcal()).isEqualTo(Math.round(2736 * 0.85));
		assertThat(target.goalPhase()).isEqualTo(GoalPhase.loseFat);
		assertThat(target.settingsId()).isEqualTo("s-1");
	}

	@Test
	void carbsNeverGoBelowZero() {
		TargetSettings proteinHeavy = TargetSettings.DEFAULTS.apply(new TargetSettings.Change(null,
				new TargetSettings.DayFactors(0, 6, 3), null, null, null, GoalPhase.loseFat, null, null), "s-1", MONDAY,
				"owner-sub", NOW);

		DayTarget target = TargetEngine.target(MONDAY, profile(Profile.Sex.female), proteinHeavy, weight(80),
				DayTarget.Recorded.NOTHING, Optional.empty());

		assertThat(target.proteinG() * 4 + target.fatG() * 9).isGreaterThan(target.kcal());
		assertThat(target.carbsG()).isZero();
	}

	@ParameterizedTest
	@CsvSource({ "500, 300, false, 500, planned", "500, 650, false, 650, recorded", "500, 500, false, 500, recorded",
			"500, 300, true, 300, recorded", "500, 0, true, 500, planned", "500, 0, false, 500, planned",
			"0, 0, true, 0, planned", "0, 0, false, 0, planned", "0, 120, false, 120, recorded" })
	void theHigherCountsWhileTheDayIsOpenAndThenTheRecording(double planned, double recorded, boolean complete,
			double counted, DayTarget.ActivityEnergy.Source source) {
		DayTarget.ActivityEnergy energy = new DayTarget.ActivityEnergy(planned,
				new DayTarget.Recorded(recorded, complete));

		assertThat(energy.kcal()).isEqualTo(counted);
		assertThat(energy.source()).isEqualTo(source);
	}

	@Test
	void theTargetCountsTheRecordingAndNamesBothFigures() {
		DayTarget target = TargetEngine.target(MONDAY, profile(Profile.Sex.male), TargetSettings.DEFAULTS,
				weight(80), new DayTarget.Recorded(1000, true), Optional.empty());

		assertThat(target.kcal()).isEqualTo(2136 + 1000);
		assertThat(target.activityKcal()).isEqualTo(1000);
		assertThat(target.activitySource()).isEqualTo(DayTarget.ActivityEnergy.Source.recorded);
		assertThat(target.plannedActivityKcal()).isEqualTo(600);
		assertThat(target.recordedActivityKcal()).isEqualTo(1000);
		assertThat(target.dayComplete()).isTrue();
	}

	@Test
	void defaultsNameEveryFactorNotYetEdited() {
		assertThat(TargetSettings.DEFAULTS.defaults()).containsExactlyElementsOf(TargetSettings.FACTORS);

		TargetSettings edited = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(1.4, null, null, null, null, null, null,
						List.of(new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36))),
				"s-1", MONDAY, "owner-sub", NOW);
		TargetSettings again = edited.apply(
				new TargetSettings.Change(null, null, null, null, null, GoalPhase.getStronger, null, null), "s-2",
				MONDAY, "owner-sub", NOW);

		assertThat(edited.defaults()).containsExactly("hard", "easy", "rest", "week", "goalPhase", "phaseShares");
		assertThat(again.defaults()).containsExactly("hard", "easy", "rest", "week", "phaseShares");
		assertThat(again.dailyLivingFactor()).isEqualTo(1.4);
	}

	@Test
	void aFastingWindowCoveringTheDayMarksItAFast() {
		TargetSettings fasting = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(null, null, null, null, null, null, null,
						List.of(new FastingWindow(DayOfWeek.SUNDAY, LocalTime.of(20, 0), 36))),
				"s-1", MONDAY, "owner-sub", NOW);

		assertThat(TargetEngine.target(MONDAY, profile(Profile.Sex.male), fasting, weight(80),
				DayTarget.Recorded.NOTHING, Optional.empty()).fast()).isTrue();
		assertThat(TargetEngine.target(MONDAY.plusDays(1), profile(Profile.Sex.male), fasting, weight(80),
				DayTarget.Recorded.NOTHING, Optional.empty()).fast()).isFalse();
	}

}
