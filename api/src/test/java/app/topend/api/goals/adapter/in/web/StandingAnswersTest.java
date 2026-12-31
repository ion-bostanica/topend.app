package app.topend.api.goals.adapter.in.web;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Version;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class StandingAnswersTest {

	static final LocalDate WEDNESDAY = LocalDate.of(2026, 12, 30);

	private static Version.Stamp stamp(int n, LocalDate day) {
		return new Version.Stamp("h-" + n, "h", day, "owner-sub", Instant.EPOCH.plusSeconds(n));
	}

	private static HabitDraft protein(double least, double days) {
		return new HabitDraft("protein", null, null, null, null, null, "days", "least", least, days);
	}

	@Test
	void anEndedHabitIsListedWithTheConditionItsOwnPageShowsNotWithOneThatNeverCameIntoForce() {
		HabitVersion first = SavedHabit.first(protein(120, 5), stamp(1, WEDNESDAY.minusWeeks(2)));
		HabitVersion next = SavedHabit.live(List.of(first)).change(protein(200, 7), stamp(2, WEDNESDAY));
		HabitVersion end = SavedHabit.live(List.of(first, next)).ending(Version.Reason.stopped, stamp(3, WEDNESDAY));
		SavedHabit ended = SavedHabit.live(List.of(first, next, end));

		StandingAnswers.HabitAnswer listed = StandingAnswers.HabitAnswer
			.of(new StandingsUseCase.HabitNow(ended, null, null));
		StandingAnswers.HabitAnswer page = StandingAnswers.HabitAnswer.of(new StandingsUseCase.HabitNow(ended, null,
				ended.rules().judge(Series.of(Map.of()), WEDNESDAY, null)));

		assertThat(listed.amount()).isEqualTo(120);
		assertThat(listed.days()).isEqualTo(5);
		assertThat(page.amount()).isEqualTo(listed.amount());
		assertThat(page.days()).isEqualTo(listed.days());
	}

}
