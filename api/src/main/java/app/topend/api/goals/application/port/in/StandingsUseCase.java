package app.topend.api.goals.application.port.in;

import java.time.LocalDate;
import java.util.List;
import java.util.NavigableMap;

import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.PlanSeen;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Standing;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.goals.domain.TypedNumber;
import reactor.core.publisher.Mono;

/**
 * Where goals and habits stand, worked out from the saved records at each call and never saved (R42, R45,
 * R155). Without a profile every call ends in {@link NoZone}, an unknown or removed id in {@link Unknown}.
 */
public interface StandingsUseCase {

	Mono<Overview> overview();

	Mono<GoalEvidence> goal(String id);

	Mono<HabitEvidence> habit(String id);

	/** The value a goal on this measure would start at today (R132). */
	Mono<Now> now(Measured.Draft about);

	Mono<Choices> choices();

	Mono<Today> today();

	/** @param standing null for an ended one, which is not judged here */
	record GoalNow(SavedGoal goal, String planName, Standing standing) {
	}

	/** @param result null for an ended one, which is not judged here */
	record HabitNow(SavedHabit habit, String planName, Habit.Result result) {
	}

	/** The active goals and habits in the owner's order, and the ended ones, the last one first. */
	record Overview(LocalDate today, String zone, List<GoalNow> goals, List<HabitNow> habits,
			List<GoalNow> endedGoals, List<HabitNow> endedHabits) {
	}

	/**
	 * One goal; an ended one as it stood on its last day.
	 *
	 * @param today the day it is judged on
	 * @param series its final values since its first line began
	 * @param numbers the typed numbers that count, newest first; empty for any other goal
	 */
	record GoalEvidence(LocalDate today, String zone, GoalNow goal, NavigableMap<LocalDate, Double> series,
			List<TypedNumber> numbers) {
	}

	/**
	 * One habit; an ended one as it stood on its last day.
	 *
	 * @param sessions of a habit that takes some by hand: all since the Monday before this week's, newest first
	 * @param next the version that starts on a later Monday, or null
	 */
	record HabitEvidence(LocalDate today, String zone, HabitNow habit, List<Done> sessions, HabitVersion next) {
	}

	/**
	 * A session that counts for a habit.
	 *
	 * @param byHand whether the owner added it
	 * @param both whether the owner keeps it beside a recorded one of its day
	 */
	record Done(String id, LocalDate date, Integer minutes, boolean byHand, boolean both) {
	}

	/**
	 * @param now null where nothing is saved, or for a typed number
	 * @param days the days {@code now} rests on
	 * @param lookedAt the days that were looked at
	 */
	record Now(Double now, List<LocalDate> days, List<LocalDate> lookedAt, StopReason stop) {
	}

	record Choices(List<String> kinds, List<PlanSeen> plans) {
	}

	/**
	 * @param tick the id of today's tick, null without one
	 */
	record HabitToday(HabitNow habit, String tick) {
	}

	record Today(LocalDate today, String zone, List<HabitToday> habits) {
	}

	/** No goal or habit has this id, or it was removed or erased. */
	class Unknown extends RuntimeException {

		public Unknown() {
			super("no such goal or habit");
		}

	}

}
