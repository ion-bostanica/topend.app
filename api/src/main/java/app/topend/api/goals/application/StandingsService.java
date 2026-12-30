package app.topend.api.goals.application;

import java.time.Clock;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.OptionalDouble;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.device.Refused;
import app.topend.api.goals.application.Sources.Need;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.application.port.out.KindsSeen;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.application.port.out.PlansSeen;
import app.topend.api.goals.application.port.out.RecordStore;
import app.topend.api.goals.domain.Entry;
import app.topend.api.goals.domain.Goal;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.Habit;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.goals.domain.Tick;
import app.topend.api.goals.domain.TypedNumber;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** Reads what is saved, asks each source once, and leaves the judging to {@link Goal} and {@link Habit}. */
@Service
public class StandingsService implements StandingsUseCase {

	/** The 14 days that the 28 days of a movement are compared with, and those 28 days (R133). */
	private static final int BEFORE_A_GOAL = 42;

	private final RecordStore<GoalVersion> goals;

	private final RecordStore<TypedNumber> numbers;

	private final RecordStore<HabitVersion> habits;

	private final RecordStore<Tick> ticks;

	private final RecordStore<Session> sessions;

	private final Sources sources;

	private final KindsSeen kinds;

	private final PlansSeen plans;

	private final Recording recording;

	@Autowired
	public StandingsService(RecordStore<GoalVersion> goals, RecordStore<TypedNumber> numbers,
			RecordStore<HabitVersion> habits, RecordStore<Tick> ticks, RecordStore<Session> sessions,
			OrderStore orders, OwnerZone owner, Sources sources, KindsSeen kinds, PlansSeen plans) {
		this(goals, numbers, habits, ticks, sessions, orders, owner, sources, kinds, plans, Clock.systemUTC());
	}

	public StandingsService(RecordStore<GoalVersion> goals, RecordStore<TypedNumber> numbers,
			RecordStore<HabitVersion> habits, RecordStore<Tick> ticks, RecordStore<Session> sessions,
			OrderStore orders, OwnerZone owner, Sources sources, KindsSeen kinds, PlansSeen plans, Clock clock) {
		this.goals = goals;
		this.numbers = numbers;
		this.habits = habits;
		this.ticks = ticks;
		this.sessions = sessions;
		this.sources = sources;
		this.kinds = kinds;
		this.plans = plans;
		this.recording = new Recording(owner, orders, clock);
	}

	/** The entries made by hand, those that stand. */
	private record Entries(List<TypedNumber> numbers, List<Tick> ticks, List<Session> sessions) {

		private static <E extends Entry> List<E> of(List<E> entries, String id) {
			return entries.stream().filter(entry -> entry.of().equals(id)).toList();
		}

		/** The number of a day with more than one entry is the one made last. */
		Series values(SavedGoal goal, Readings readings) {
			if (goal.measured().measure() != Measure.typed) {
				return readings.of(goal.measured());
			}
			Map<LocalDate, Double> values = new HashMap<>();
			of(this.numbers, goal.id()).stream()
				.sorted(Comparator.comparing(TypedNumber::madeAt).thenComparing(TypedNumber::savedAt))
				.forEach(number -> values.put(number.date(), number.value()));
			return Series.of(values);
		}

		/** A session added by hand counts for its habit alone (R141). */
		Series values(SavedHabit habit, Readings readings) {
			Measured measured = habit.measured();
			if (measured.measure() == Measure.tick) {
				return Series.of(of(this.ticks, habit.id()).stream()
					.collect(Collectors.toMap(Tick::date, tick -> 1.0, (one, other) -> one)));
			}
			if (!measured.takesSessions()) {
				return readings.of(measured);
			}
			return readings.of(measured)
				.with(of(this.sessions, habit.id()).stream()
					.collect(Collectors.toMap(Session::date,
							session -> measured.measure() == Measure.trainingMinutes ? session.minutes() : 1.0,
							Double::sum)));
		}

	}

	private static <E extends Entry> Mono<List<E>> standing(Flux<E> records) {
		return records.collectList().map(Entry::standing);
	}

	private Mono<List<SavedGoal>> allGoals() {
		return this.goals.all().collectList().map(SavedGoal::all);
	}

	private Mono<List<SavedHabit>> allHabits() {
		return this.habits.all().collectList().map(SavedHabit::all);
	}

	private static Need need(SavedGoal goal) {
		return new Need(goal.measured(), goal.start().minusDays(BEFORE_A_GOAL));
	}

	private static Need need(SavedHabit habit) {
		return new Need(habit.measured(), Habit.mondayOf(habit.made()));
	}

	/** An ended one needs no days here, only the name of its plan. */
	private static Stream<Need> ended(List<Measured> measured, LocalDate today) {
		return measured.stream()
			.filter(each -> each.measure() == Measure.plan)
			.map(each -> new Need(each, today));
	}

	@Override
	public Mono<Overview> overview() {
		return this.recording.zone().flatMap(zone -> {
			LocalDate today = this.recording.today(zone);
			return Mono
				.zip(allGoals(), allHabits(), this.recording.order(ListOrder.GOALS),
						this.recording.order(ListOrder.HABITS), standing(this.numbers.all()),
						standing(this.ticks.all()), standing(this.sessions.all()))
				.flatMap(saved -> {
					List<SavedGoal> active = Listed.active(saved.getT1(), saved.getT3());
					List<SavedHabit> activeHabits = Listed.active(saved.getT2(), saved.getT4());
					List<SavedGoal> ended = Listed.ended(saved.getT1());
					List<SavedHabit> endedHabits = Listed.ended(saved.getT2());
					Entries entries = new Entries(saved.getT5(), saved.getT6(), saved.getT7());
					List<Need> needs = Stream
						.of(active.stream().map(StandingsService::need),
								activeHabits.stream().map(StandingsService::need),
								ended(ended.stream().map(SavedGoal::measured).toList(), today),
								ended(endedHabits.stream().map(SavedHabit::measured).toList(), today))
						.flatMap(Function.identity())
						.toList();
					return this.sources.read(needs, today, zone)
						.map(readings -> new Overview(today, zone.getId(),
								active.stream().map(goal -> judged(goal, entries, readings, today)).toList(),
								activeHabits.stream().map(habit -> judged(habit, entries, readings, today)).toList(),
								ended.stream()
									.map(goal -> new GoalNow(goal, readings.planName(goal.measured()), null))
									.toList(),
								endedHabits.stream()
									.map(habit -> new HabitNow(habit, readings.planName(habit.measured()), null))
									.toList()));
				});
		});
	}

	private static GoalNow judged(SavedGoal goal, Entries entries, Readings readings, LocalDate today) {
		return new GoalNow(goal, readings.planName(goal.measured()),
				goal.rules().judge(entries.values(goal, readings), today, stop(goal, readings)));
	}

	private static HabitNow judged(SavedHabit habit, Entries entries, Readings readings, LocalDate today) {
		return new HabitNow(habit, readings.planName(habit.measured()),
				habit.rules().judge(entries.values(habit, readings), today, stop(habit, readings)));
	}

	/** What stopped after an ended one was over says nothing about it. */
	private static StopReason stop(Listed listed, Readings readings) {
		Measured measured = switch (listed) {
			case SavedGoal goal -> goal.measured();
			case SavedHabit habit -> habit.measured();
			default -> throw new IllegalArgumentException("neither a goal nor a habit");
		};
		return listed.active() ? readings.stop(measured) : null;
	}

	@Override
	public Mono<GoalEvidence> goal(String id) {
		return this.recording.zone()
			.flatMap(zone -> Mono
				.zip(this.goals.of(id).collectList().map(saved -> only(SavedGoal.all(saved))),
						standing(this.numbers.of(id)))
				.flatMap(saved -> {
					SavedGoal goal = saved.getT1();
					LocalDate today = this.recording.today(zone);
					LocalDate judgedOn = goal.active() ? today : goal.endedOn();
					Entries entries = new Entries(saved.getT2(), List.of(), List.of());
					return this.sources.read(List.of(need(goal)), today, zone)
						.map(readings -> new GoalEvidence(judgedOn, zone.getId(),
								judged(goal, entries, readings, judgedOn),
								entries.values(goal, readings)
									.finalValues(goal.measured().measure(), goal.start(), judgedOn),
								saved.getT2()
									.stream()
									.sorted(Comparator.comparing(TypedNumber::date)
										.thenComparing(TypedNumber::madeAt)
										.reversed())
									.toList()));
				}));
	}

	@Override
	public Mono<HabitEvidence> habit(String id) {
		return this.recording.zone()
			.flatMap(zone -> Mono
				.zip(this.habits.of(id).collectList().map(saved -> only(SavedHabit.all(saved))),
						standing(this.ticks.of(id)), standing(this.sessions.of(id)))
				.flatMap(saved -> {
					SavedHabit habit = saved.getT1();
					LocalDate today = this.recording.today(zone);
					LocalDate judgedOn = habit.active() ? today : habit.endedOn();
					LocalDate lastWeek = Habit.mondayOf(judgedOn).minusWeeks(1);
					Entries entries = new Entries(List.of(), saved.getT2(), saved.getT3());
					return this.sources
						.read(List.of(need(habit), new Need(habit.measured(), lastWeek)), today, zone)
						.map(readings -> new HabitEvidence(judgedOn, zone.getId(),
								judged(habit, entries, readings, judgedOn),
								sessions(habit, saved.getT3(), readings, lastWeek, judgedOn),
								habit.active() ? habit.comingAfter(today) : null));
				}));
	}

	private static <L> L only(List<L> found) {
		if (found.isEmpty()) {
			throw new Unknown();
		}
		return found.getFirst();
	}

	private static List<Done> sessions(SavedHabit habit, List<Session> added, Readings readings, LocalDate from,
			LocalDate to) {
		if (!habit.measured().takesSessions()) {
			return List.of();
		}
		return Stream
			.concat(readings.recorded(habit.measured(), from)
				.stream()
				.map(session -> new Done(session.id(), session.date(), session.minutes(), false, false)),
					added.stream()
						.map(session -> new Done(session.id(), session.date(), session.minutes(), true,
								session.both())))
			.filter(session -> !session.date().isBefore(from) && !session.date().isAfter(to))
			.sorted(Comparator.comparing(Done::date).reversed())
			.toList();
	}

	@Override
	public Mono<Now> now(Measured.Draft about) {
		return this.recording.zone().flatMap(zone -> {
			Measured measured = Measured.of(about);
			if (measured.measure() == Measure.tick) {
				throw new Refused("measure");
			}
			LocalDate today = this.recording.today(zone);
			List<LocalDate> lookedAt = measured.measure().lookedAt(today);
			LocalDate from = lookedAt.isEmpty() ? today : lookedAt.getFirst();
			return this.sources.read(List.of(new Need(measured, from)), today, zone).map(readings -> {
				Series values = readings.of(measured);
				OptionalDouble now = Goal.current(measured.measure(), values, today);
				return new Now(now.isPresent() ? now.getAsDouble() : null,
						List.copyOf(values.finalValues(measured.measure(), from, today).keySet()), lookedAt,
						readings.stop(measured));
			});
		});
	}

	@Override
	public Mono<Choices> choices() {
		return this.recording.zone().then(Mono.zip(this.kinds.kinds(), this.plans.plans(), Choices::new));
	}

	@Override
	public Mono<Today> today() {
		return this.recording.zone().flatMap(zone -> {
			LocalDate today = this.recording.today(zone);
			return Mono
				.zip(allHabits(), this.recording.order(ListOrder.HABITS), standing(this.ticks.all()),
						standing(this.sessions.all()))
				.flatMap(saved -> {
					List<SavedHabit> active = Listed.active(saved.getT1(), saved.getT2());
					Entries entries = new Entries(List.of(), saved.getT3(), saved.getT4());
					return this.sources.read(active.stream().map(StandingsService::need).toList(), today, zone)
						.map(readings -> new Today(today, zone.getId(),
								active.stream()
									.map(habit -> new HabitToday(judged(habit, entries, readings, today),
											Entries.of(saved.getT3(), habit.id())
												.stream()
												.filter(tick -> tick.date().equals(today))
												.map(Tick::id)
												.findFirst()
												.orElse(null)))
									.toList()));
				});
		});
	}

}
