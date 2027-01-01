package app.topend.api.planning.adapter.out.goals;

import java.time.LocalDate;
import java.util.List;
import java.util.stream.Stream;

import app.topend.api.goals.application.port.in.GoalsUseCase;
import app.topend.api.goals.application.port.in.HabitsUseCase;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.planning.application.port.out.AimSource;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.AimResult;
import app.topend.api.planning.domain.Aims;
import app.topend.api.planning.domain.Named;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Goals and habits; one measured by a medication, supplement or routine is dropped before it is read (R163). */
@Component
public class PlanningGoals implements AimSource {

	private final GoalsUseCase goals;

	private final HabitsUseCase habits;

	private final StandingsUseCase standings;

	public PlanningGoals(GoalsUseCase goals, HabitsUseCase habits, StandingsUseCase standings) {
		this.goals = goals;
		this.habits = habits;
		this.standings = standings;
	}

	private static boolean maySend(Measured measured) {
		return measured.measure() != Measure.plan;
	}

	@Override
	public Mono<Aims> aims() {
		return Mono.zip(this.goals.goals(), this.habits.habits(),
				(goals, habits) -> new Aims(
						Stream
							.of(goals(goals.active()), habits(habits.active(), habits.today()), goals(goals.ended()),
									habits(habits.ended(), habits.today()))
							.flatMap(each -> each)
							.toList(),
						Stream
							.concat(goals.active().stream().map(SavedGoal::measured),
									habits.active().stream().map(SavedHabit::measured))
							.anyMatch(measured -> !maySend(measured))));
	}

	private static Stream<Named> goals(List<SavedGoal> goals) {
		return goals.stream().filter(goal -> maySend(goal.measured())).map(goal -> {
			Measured measured = goal.measured();
			return new Named(new Aim(Aim.Kind.goal, goal.id()), goal.active(), goal.latest().name(), measured.name(),
					measured.kind(), measured.how(), measured.unit(), null, null, null, null);
		});
	}

	/** With the condition of this week, of an ended one that of the week it ended in, as Goals shows it. */
	private static Stream<Named> habits(List<SavedHabit> habits, LocalDate today) {
		return habits.stream().filter(habit -> maySend(habit.measured())).map(habit -> {
			Measured measured = habit.measured();
			HabitVersion week = habit.inForceOn(Habit.mondayOf(habit.active() ? today : habit.endedOn()));
			return new Named(new Aim(Aim.Kind.habit, habit.id()), habit.active(), habit.latest().text(),
					measured.name(), measured.kind(), measured.how(), measured.unit(), week.way().name(),
					week.op() == null ? null : week.op().name(), week.amount(), week.days());
		});
	}

	@Override
	public Mono<List<AimResult>> results() {
		return this.standings.overview()
			.map(all -> Stream
				.concat(all.goals()
					.stream()
					.filter(now -> maySend(now.goal().measured()))
					.map(now -> new AimResult(new Aim(Aim.Kind.goal, now.goal().id()), now.goal().name(),
							AimWords.asks(now.goal()), AimWords.result(now.goal(), now.standing()))),
						all.habits()
							.stream()
							.filter(now -> maySend(now.habit().measured()))
							.map(now -> new AimResult(new Aim(Aim.Kind.habit, now.habit().id()), now.habit().name(),
									AimWords.asks(now.habit(), now.result()),
									AimWords.result(now.habit(), now.result()))))
				.toList());
	}

}
