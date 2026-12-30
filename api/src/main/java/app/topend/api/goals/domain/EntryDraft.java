package app.topend.api.goals.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import app.topend.api.device.DeviceRecord;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;

/**
 * A typed number, a tick or a session as the device sends it, unchecked; also a change of one or, with
 * {@code removed}, its removal. A change keeps the date and the value it does not name.
 *
 * @param about the id of the entry that is changed or removed; a tick needs none, its day names it
 * @param value of a typed number
 * @param minutes of a session
 * @param both of a session: whether to keep it beside a recorded one
 * @param ageMs how long ago it was made
 */
public record EntryDraft(String id, String after, String about, LocalDate date, Double value, Double minutes,
		Boolean both, Boolean removed, Long ageMs) {

	private static final int MAX_MINUTES = 600;

	/** When an entry arrives, by the service's clock, and who sent it. */
	public record Arrival(LocalDate today, Instant now, String author) {
	}

	/** Whether {@code saved}, found under this id, is this entry, sent before for the same goal or habit. */
	public boolean repeats(Entry saved, String of) {
		if (!saved.of().equals(of) || saved.removed() != removal()
				|| (this.date != null && !this.date.equals(saved.date()))) {
			return false;
		}
		return removal() || switch (saved) {
			case TypedNumber number -> this.value == null || this.value.equals(number.value());
			case Session session -> this.minutes == null || this.minutes == session.minutes().doubleValue();
			default -> true;
		};
	}

	/** @param saved every number of the goal */
	public TypedNumber number(SavedGoal goal, List<TypedNumber> saved, Arrival arrival) {
		requireMeasure(goal.measured().measure() == Measure.typed);
		TypedNumber before = changed(saved);
		LocalDate day = day(before, goal, arrival);
		Double checkedValue = null;
		if (!removal()) {
			checkedValue = this.value == null && before != null ? before.value()
					: goal.measured().checked(this.value, "value");
		}
		return new TypedNumber(this.id, this.after, entryId(saved), goal.id(), day, checkedValue, removal(),
				DeviceRecord.made(arrival.now(), this.ageMs), arrival.author(), savedAt(saved, arrival));
	}

	/** @param saved every tick of the habit */
	public Tick tick(SavedHabit habit, List<Tick> saved, Arrival arrival) {
		requireMeasure(habit.measured().measure() == Measure.tick);
		return new Tick(this.id, this.after, habit.id(), day(null, habit, arrival), removal(),
				DeviceRecord.made(arrival.now(), this.ageMs), arrival.author(), savedAt(saved, arrival));
	}

	/** @param saved every session of the habit */
	public Session session(SavedHabit habit, List<Session> saved, Arrival arrival) {
		requireMeasure(habit.measured().takesSessions());
		Session before = changed(saved);
		LocalDate day = day(before, habit, arrival);
		Integer checkedMinutes = null;
		if (!removal()) {
			checkedMinutes = this.minutes == null && before != null ? before.minutes()
					: Fields.whole(this.minutes, 1, MAX_MINUTES, "minutes");
		}
		boolean keepsBoth = this.both == null ? before != null && before.both() : this.both;
		return new Session(this.id, this.after, entryId(saved), habit.id(), day, checkedMinutes, keepsBoth, removal(),
				DeviceRecord.made(arrival.now(), this.ageMs), arrival.author(), savedAt(saved, arrival));
	}

	private boolean removal() {
		return Boolean.TRUE.equals(this.removed);
	}

	private static void requireMeasure(boolean fits) {
		if (!fits) {
			throw new Refused("measure");
		}
	}

	/** The entry this changes or removes, null for a new one; one removed before can be removed again. */
	private <E extends Entry> E changed(List<E> saved) {
		if (this.about == null) {
			if (removal()) {
				throw new Refused("about");
			}
			return null;
		}
		E named = named(saved, this.about).orElseThrow(() -> new Refused(Refused.GONE));
		return Entry.standing(saved)
			.stream()
			.filter(entry -> entry.entryId().equals(named.entryId()))
			.findFirst()
			.or(() -> removal() ? Optional.of(named) : Optional.empty())
			.orElseThrow(() -> new Refused(Refused.GONE));
	}

	/** One that names only its device's previous record belongs to the entry of that record. */
	private String entryId(List<? extends Entry> saved) {
		return named(saved, this.about == null ? this.after : this.about).map(Entry::entryId).orElse(this.id);
	}

	private static <E extends Entry> Optional<E> named(List<E> saved, String id) {
		return saved.stream().filter(entry -> entry.id().equals(id)).findFirst();
	}

	/** An ended goal or habit takes the days up to its last one; a removal is always taken. */
	private LocalDate day(Entry before, Listed of, Arrival arrival) {
		LocalDate day = Fields.date(this.date == null && before != null ? before.date() : this.date, "date");
		if (day.isAfter(arrival.today()) || (this.ageMs != null && this.ageMs < 0)) {
			throw new Refused("ahead");
		}
		if (!removal() && !of.active() && day.isAfter(of.endedOn())) {
			throw new Refused("ended");
		}
		return day;
	}

	private static Instant savedAt(List<? extends Entry> saved, Arrival arrival) {
		return SavedTimes.after(arrival.now(), saved.stream().map(Entry::savedAt));
	}

}
