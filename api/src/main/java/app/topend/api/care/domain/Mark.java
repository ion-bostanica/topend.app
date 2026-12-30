package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.device.DeviceRecord;

/**
 * A mark of one item on one day (R34, R94).
 *
 * @param state for a routine the state all its steps share, {@code open} when they differ
 * @param steps the state of every step of {@code madeFor}, in its order; empty without steps
 */
public record Mark(String id, String after, String planId, String versionId, LocalDate date, DayPart part,
		MarkState state, List<StepMark> steps, MadeFor madeFor, Instant madeAt, String author,
		Instant savedAt) implements DeviceRecord {

	public record StepMark(String id, MarkState state) {
	}

	public Mark {
		steps = steps == null ? List.of() : List.copyOf(steps);
	}

	/** Whether nothing is marked any more: not the item and none of its steps. */
	public boolean cleared() {
		return this.state == MarkState.open && this.steps.stream().allMatch(step -> step.state() == MarkState.open);
	}

	public boolean of(String plan, DayPart dayPart) {
		return this.planId.equals(plan) && this.part == dayPart;
	}

}
