package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import app.topend.api.care.domain.Mark.StepMark;
import app.topend.api.device.DeviceRecord;
import app.topend.api.device.Refused;

/**
 * A mark as the device sends it, unchecked.
 *
 * @param steps a routine's steps by id; one left out is open. Without any, {@code state} is that of
 * every step
 * @param ageMs how long ago it was made
 */
public record MarkDraft(String id, String after, String planId, String versionId, LocalDate date, String part,
		String state, Map<String, String> steps, Long ageMs) {

	/** Whether {@code saved}, found under this id, is this mark, sent before. */
	public boolean repeats(Mark saved) {
		return saved.planId().equals(this.planId) && saved.date().equals(this.date)
				&& saved.part().name().equals(this.part);
	}

	/** The day the mark applies to. */
	public LocalDate checkedDate() {
		if (this.date == null || !PlanDraft.savable(this.date)) {
			throw new Refused("date");
		}
		return this.date;
	}

	/**
	 * The mark, made for the item as the named version lists it.
	 *
	 * @param saved every record of the plan
	 * @param sameDay every mark of the day
	 */
	public Mark mark(List<PlanVersion> saved, List<Mark> sameDay, LocalDate today, Instant now, Instant savedAt,
			String author) {
		DayPart dayPart = PlanDraft.oneOf(DayPart.values(), this.part, "part");
		MarkState marked = PlanDraft.oneOf(MarkState.values(), this.state, "state");
		Plan plan = Plan.of(saved).orElseThrow(() -> new Refused(Refused.GONE));
		PlanVersion version = PlanVersion.named(saved, this.versionId);
		if (this.date.isAfter(today)) {
			throw new Refused("ahead");
		}
		boolean listed = CareDay.item(plan, this.date, dayPart, sameDay).isPresent();
		MadeFor madeFor = version.itemOn(this.date, dayPart)
			.filter(item -> listed)
			.orElseThrow(() -> new Refused("notDue"));
		List<StepMark> stepMarks = stepMarks(madeFor.steps(), marked);
		return new Mark(this.id, this.after, this.planId, this.versionId, this.date, dayPart,
				stepMarks.isEmpty() ? marked : shared(stepMarks), stepMarks, madeFor,
				DeviceRecord.made(now, this.ageMs), author, savedAt);
	}

	private List<StepMark> stepMarks(List<PlanVersion.Step> of, MarkState marked) {
		if (of.isEmpty()) {
			return List.of();
		}
		if (this.steps == null || this.steps.isEmpty()) {
			return of.stream().map(step -> new StepMark(step.id(), marked)).toList();
		}
		if (!of.stream().map(PlanVersion.Step::id).toList().containsAll(this.steps.keySet())
				|| this.steps.values().stream().anyMatch(Objects::isNull)) {
			throw new Refused("steps");
		}
		return of.stream()
			.map(step -> new StepMark(step.id(), PlanDraft.oneOf(MarkState.values(),
					this.steps.getOrDefault(step.id(), MarkState.open.name()), "steps")))
			.toList();
	}

	private static MarkState shared(List<StepMark> steps) {
		MarkState first = steps.getFirst().state();
		return steps.stream().allMatch(step -> step.state() == first) ? first : MarkState.open;
	}

}
