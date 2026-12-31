package app.topend.api.goals.adapter.in.web;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.PlanSeen;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Standing;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.goals.domain.Version;
import app.topend.api.goals.domain.Week;

/** Goals and habits with their results, as every address that reads them answers. */
final class StandingAnswers {

	private static final Map<Standing.State, String> STATUS = Map.of(Standing.State.ahead, "ahead",
			Standing.State.onTrack, "on", Standing.State.atRisk, "risk", Standing.State.offTrack, "off",
			Standing.State.stalled, "stalled", Standing.State.notEnoughData, "none", Standing.State.reachedEarly,
			"early", Standing.State.reached, "reached", Standing.State.notReached, "not", Standing.State.stopped,
			"noSource");

	private static final Map<Week.State, String> WEEK = Map.of(Week.State.kept, "kept", Week.State.missed, "missed",
			Week.State.notEnoughData, "none", Week.State.running, "run");

	private static final Map<Week.Mark, String> DAY = Map.of(Week.Mark.held, "held", Week.Mark.failed, "not",
			Week.Mark.unknown, "unknown", Week.Mark.open, "open");

	private StandingAnswers() {
	}

	private static Double rounded(Double value) {
		return value == null ? null : (Double) (Math.round(value * 1000) / 1000.0);
	}

	record OverviewAnswer(LocalDate today, String zone, List<GoalAnswer> goals, List<HabitAnswer> habits,
			EndedAnswer ended) {

		static OverviewAnswer of(StandingsUseCase.Overview all) {
			return new OverviewAnswer(all.today(), all.zone(), all.goals().stream().map(GoalAnswer::of).toList(),
					all.habits().stream().map(HabitAnswer::of).toList(),
					new EndedAnswer(all.endedGoals().stream().map(GoalAnswer::of).toList(),
							all.endedHabits().stream().map(HabitAnswer::of).toList()));
		}

	}

	record EndedAnswer(List<GoalAnswer> goals, List<HabitAnswer> habits) {
	}

	/** @param reason finished or stopped */
	record EndAnswer(LocalDate date, Version.Reason reason) {

		static EndAnswer of(Version end) {
			return switch (end) {
				case GoalVersion goal -> new EndAnswer(goal.savedOn(), goal.reason());
				case HabitVersion habit -> new EndAnswer(habit.savedOn(), habit.reason());
				case null, default -> null;
			};
		}

	}

	/** @param name what the owner called it, or null */
	record GoalAnswer(String id, String name, String measure, String kind, String how, String plan, String planName,
			String unit, GoalVersion.Type type, LocalDate from, Double start, Double target, LocalDate end,
			EndAnswer ended, ResultAnswer result) {

		static GoalAnswer of(StandingsUseCase.GoalNow now) {
			SavedGoal goal = now.goal();
			GoalVersion latest = goal.latest();
			Measured measured = goal.measured();
			return new GoalAnswer(goal.id(), latest.name(), measured.name(), measured.kind(), measured.how(),
					measured.plan(), now.planName(), measured.unit(), latest.type(), latest.from(), goal.lineStart(),
					latest.target(), latest.end(), EndAnswer.of(goal.end()),
					now.standing() == null ? null : ResultAnswer.of(now.standing(), measured.measure()));
		}

	}

	/**
	 * @param days the days looked at, {@code used} those of them that count
	 * @param need how many of the last 14 days have to count
	 */
	record ResultAnswer(String status, StopReason reason, Double now, Double line, Double margin,
			List<LocalDate> days, List<LocalDate> used, int need, Double moved, Double asked) {

		static ResultAnswer of(Standing standing, Measure measure) {
			return new ResultAnswer(STATUS.get(standing.state()), standing.stop(), rounded(standing.now()),
					rounded(standing.line()), rounded(standing.margin()), measure.lookedAt(standing.until()),
					standing.days(), measure.needed(), rounded(standing.moved()), rounded(standing.asked()));
		}

	}

	record GoalEvidenceAnswer(LocalDate today, String zone, GoalAnswer goal, List<ValueAnswer> series,
			List<EarlierAnswer> earlier, List<NumberAnswer> numbers) {

		static GoalEvidenceAnswer of(StandingsUseCase.GoalEvidence evidence) {
			return new GoalEvidenceAnswer(evidence.today(), evidence.zone(), GoalAnswer.of(evidence.goal()),
					evidence.series()
						.entrySet()
						.stream()
						.map(day -> new ValueAnswer(day.getKey(), rounded(day.getValue())))
						.toList(),
					evidence.goal().goal().earlier().stream().map(EarlierAnswer::of).toList(),
					evidence.numbers()
						.stream()
						.map(number -> new NumberAnswer(number.id(), number.date(), number.value()))
						.toList());
		}

	}

	record ValueAnswer(LocalDate date, Double value) {
	}

	record NumberAnswer(String id, LocalDate date, Double value) {
	}

	/** @param changedOn the day the next line took its place */
	record EarlierAnswer(LocalDate from, Double start, Double target, LocalDate end, Double margin,
			LocalDate changedOn) {

		static EarlierAnswer of(SavedGoal.Earlier earlier) {
			GoalVersion version = earlier.version();
			return new EarlierAnswer(version.from(), version.start(), version.target(), version.end(),
					version.margin(), earlier.changedOn());
		}

	}

	/** The condition is the one of this week, of an ended one that of the week it ended in. */
	record HabitAnswer(String id, String text, String measure, String kind, String how, String plan, String planName,
			HabitVersion.Way way, HabitVersion.Op op, Double amount, Integer days, LocalDate made, EndAnswer ended,
			StreakAnswer result) {

		static HabitAnswer of(StandingsUseCase.HabitNow now) {
			SavedHabit habit = now.habit();
			Measured measured = habit.measured();
			HabitVersion week = habit.inForceOn(now.result() == null ? Habit.mondayOf(habit.endedOn())
					: now.result().weeks().getLast().monday());
			return new HabitAnswer(habit.id(), habit.latest().text(), measured.name(), measured.kind(),
					measured.how(), measured.plan(), now.planName(), week.way(), week.op(), week.amount(),
					week.days(), habit.made(), EndAnswer.of(habit.end()),
					now.result() == null ? null : StreakAnswer.of(now.result()));
		}

	}

	/** @param weeks up to five, the running one last */
	record StreakAnswer(int streak, StopReason reason, List<WeekAnswer> weeks) {

		static StreakAnswer of(Habit.Result result) {
			return new StreakAnswer(result.streak(), result.stop(),
					result.weeks().stream().map(WeekAnswer::of).toList());
		}

	}

	/** @param days what each day from Monday on is: held, not, unknown or open */
	record WeekAnswer(LocalDate from, String state, Double count, Double want, int left, long unknown,
			List<String> days) {

		static WeekAnswer of(Week week) {
			return new WeekAnswer(week.monday(), WEEK.get(week.state()), rounded(week.done()), rounded(week.wanted()),
					week.left(), week.days().stream().filter(day -> day.mark() == Week.Mark.unknown).count(),
					week.days().stream().map(day -> DAY.get(day.mark())).toList());
		}

	}

	record HabitEvidenceAnswer(LocalDate today, String zone, HabitAnswer habit, List<SessionAnswer> sessions,
			NextAnswer next) {

		static HabitEvidenceAnswer of(StandingsUseCase.HabitEvidence evidence) {
			return new HabitEvidenceAnswer(evidence.today(), evidence.zone(), HabitAnswer.of(evidence.habit()),
					evidence.sessions().stream().map(SessionAnswer::of).toList(), NextAnswer.of(evidence.next()));
		}

	}

	/** @param source watch, or hand for one the owner added */
	record SessionAnswer(String id, LocalDate date, Integer minutes, String source, boolean both) {

		static SessionAnswer of(StandingsUseCase.Done session) {
			return new SessionAnswer(session.id(), session.date(), session.minutes(),
					session.byHand() ? "hand" : "watch", session.both());
		}

	}

	record NextAnswer(LocalDate from, HabitVersion.Way way, HabitVersion.Op op, Double amount, Integer days) {

		static NextAnswer of(HabitVersion next) {
			return next == null ? null
					: new NextAnswer(next.from(), next.way(), next.op(), next.amount(), next.days());
		}

	}

	record NowAnswer(Double now, StopReason reason, List<LocalDate> days, List<LocalDate> used) {

		static NowAnswer of(StandingsUseCase.Now now) {
			return new NowAnswer(rounded(now.now()), now.stop(), now.lookedAt(), now.days());
		}

	}

	record ChoicesAnswer(List<String> kinds, List<PlanSeen> plans) {
	}

	record TodayAnswer(LocalDate today, String zone, List<HabitTodayAnswer> habits) {

		static TodayAnswer of(StandingsUseCase.Today today) {
			return new TodayAnswer(today.today(), today.zone(),
					today.habits().stream().map(HabitTodayAnswer::of).toList());
		}

	}

	/** @param tick the id of today's tick, or null */
	record HabitTodayAnswer(String id, String text, String measure, String kind, String how, String plan,
			String planName, HabitVersion.Way way, HabitVersion.Op op, Double amount, Integer days, StopReason reason,
			WeekAnswer week, String tick) {

		static HabitTodayAnswer of(StandingsUseCase.HabitToday today) {
			HabitAnswer habit = HabitAnswer.of(today.habit());
			return new HabitTodayAnswer(habit.id(), habit.text(), habit.measure(), habit.kind(), habit.how(),
					habit.plan(), habit.planName(), habit.way(), habit.op(), habit.amount(), habit.days(),
					habit.result().reason(), habit.result().weeks().getLast(), today.tick());
		}

	}

}
