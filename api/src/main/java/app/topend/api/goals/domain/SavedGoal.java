package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.goals.domain.Version.Action;
import app.topend.api.goals.domain.Version.Reason;
import app.topend.api.goals.domain.Version.Stamp;

/**
 * A goal as its saved records make it.
 *
 * @param versions what it asked, oldest first, at least one; the last one counts
 * @param end the record that ended it, or null while it is active
 */
public record SavedGoal(String id, List<GoalVersion> versions, GoalVersion end) implements Listed {

	/** Every goal that was not removed, ended ones too, in the order they were first saved. */
	public static List<SavedGoal> all(List<GoalVersion> saved) {
		return Version.kept(saved).stream().map(SavedGoal::of).toList();
	}

	/** The goal these records are of; refused with {@code gone} when it is unknown, removed or erased. */
	public static SavedGoal live(List<GoalVersion> saved) {
		return all(saved).stream().findFirst().orElseThrow(() -> new Refused(Refused.GONE));
	}

	private static SavedGoal of(List<GoalVersion> records) {
		return new SavedGoal(records.getFirst().goalId(),
				records.stream().filter(record -> record.action() == Action.version).toList(),
				records.stream().filter(record -> record.action() == Action.end).findFirst().orElse(null));
	}

	public static GoalVersion first(GoalDraft draft, Stamp stamp) {
		return draft.first(stamp);
	}

	public GoalVersion change(GoalDraft draft, Stamp stamp) {
		requireActive();
		return draft.after(latest(), stamp);
	}

	public GoalVersion ending(Reason reason, Stamp stamp) {
		requireActive();
		return GoalVersion.ending(reason, stamp);
	}

	public GoalVersion removal(Stamp stamp) {
		return GoalVersion.removal(stamp);
	}

	public GoalVersion latest() {
		return this.versions.getLast();
	}

	public Measured measured() {
		return latest().measured();
	}

	@Override
	public String name() {
		return latest().name() == null ? measured().words() : latest().name();
	}

	@Override
	public LocalDate endedOn() {
		return this.end == null ? null : this.end.savedOn();
	}

	/** The first day of its first line. */
	public LocalDate start() {
		return this.versions.getFirst().from();
	}

	/** An earlier line and the day another one took its place (R135). */
	public record Earlier(GoalVersion version, LocalDate changedOn) {
	}

	/** The lines before the one that counts, oldest first; a change of the name alone made none. */
	public List<Earlier> earlier() {
		List<Earlier> earlier = new ArrayList<>();
		for (int i = 1; i < this.versions.size(); i++) {
			GoalVersion before = this.versions.get(i - 1);
			if (!before.line().equals(this.versions.get(i).line())) {
				earlier.add(new Earlier(before, this.versions.get(i).savedOn()));
			}
		}
		return List.copyOf(earlier);
	}

	/** The value its line starts at, of a number to keep the one that was sent, or null. */
	public Double lineStart() {
		Line line = rules().lines().getLast();
		return line.keeps() ? latest().start() : (Double) line.on(line.from());
	}

	/** The goal as the rules of its status read it. */
	public Goal rules() {
		return new Goal(measured().measure(), this.versions.stream().map(GoalVersion::line).toList());
	}

}
