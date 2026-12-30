package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.goals.domain.Version.Action;
import app.topend.api.goals.domain.Version.Reason;
import app.topend.api.goals.domain.Version.Stamp;

/**
 * A habit as its saved records make it.
 *
 * @param made the day it was made
 * @param versions those that count, oldest first, at least one: the one in force in a week is the last
 * that starts on or before its Monday
 * @param end the record that ended it, or null while it is active
 */
public record SavedHabit(String id, LocalDate made, List<HabitVersion> versions, HabitVersion end) implements Listed {

	/** Every habit that was not removed, ended ones too, in the order they were first saved. */
	public static List<SavedHabit> all(List<HabitVersion> saved) {
		return Version.kept(saved).stream().map(SavedHabit::of).toList();
	}

	/** The habit these records are of; refused with {@code gone} when it is unknown, removed or erased. */
	public static SavedHabit live(List<HabitVersion> saved) {
		return all(saved).stream().findFirst().orElseThrow(() -> new Refused(Refused.GONE));
	}

	/** A later version replaces those from its Monday on, and one that had not started when it was saved. */
	private static SavedHabit of(List<HabitVersion> records) {
		List<HabitVersion> counting = new ArrayList<>();
		records.stream().filter(record -> record.action() == Action.version).forEach(next -> {
			counting.removeIf(
					earlier -> !earlier.from().isBefore(next.from()) || earlier.from().isAfter(next.savedOn()));
			counting.add(next);
		});
		return new SavedHabit(records.getFirst().habitId(), records.getFirst().savedOn(), List.copyOf(counting),
				records.stream().filter(record -> record.action() == Action.end).findFirst().orElse(null));
	}

	public static HabitVersion first(HabitDraft draft, Stamp stamp) {
		return draft.first(stamp);
	}

	public HabitVersion change(HabitDraft draft, Stamp stamp) {
		requireActive();
		return draft.after(latest(), stamp);
	}

	public HabitVersion ending(Reason reason, Stamp stamp) {
		requireActive();
		return HabitVersion.ending(reason, stamp);
	}

	public HabitVersion removal(Stamp stamp) {
		return HabitVersion.removal(stamp);
	}

	/** The version saved last, a coming one included. */
	public HabitVersion latest() {
		return this.versions.getLast();
	}

	public Measured measured() {
		return latest().measured();
	}

	@Override
	public String name() {
		return latest().text() == null ? measured().words() : latest().text();
	}

	@Override
	public LocalDate endedOn() {
		return this.end == null ? null : this.end.savedOn();
	}

	/** The version whose condition holds in the week of {@code day}. */
	public HabitVersion inForceOn(LocalDate day) {
		return this.versions.stream()
			.filter(version -> !version.from().isAfter(day))
			.reduce((earlier, later) -> later)
			.orElse(this.versions.getFirst());
	}

	/** The version that starts after {@code day}, or null (R143). */
	public HabitVersion comingAfter(LocalDate day) {
		return latest().from().isAfter(day) ? latest() : null;
	}

	/** The habit as the rules of its weeks read it. */
	public Habit rules() {
		return new Habit(measured().measure(), this.made,
				this.versions.stream()
					.map(version -> new Habit.Version(version.from(), version.condition()))
					.toList());
	}

}
