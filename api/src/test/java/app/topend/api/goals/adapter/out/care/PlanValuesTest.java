package app.topend.api.goals.adapter.out.care;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.KnownPlan;
import app.topend.api.care.domain.MadeFor;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.PlanVersion.Action;
import app.topend.api.care.domain.PlanVersion.Slot;
import app.topend.api.care.domain.PlanVersion.Step;
import app.topend.api.care.domain.Schedule;
import app.topend.api.care.domain.Use;
import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.StopReason;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.mockito.Mockito;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;

/** The values of a plan or routine, from days as care itself makes them. */
class PlanValuesTest {

	static final LocalDate MONDAY = LocalDate.of(2026, 11, 30);

	static final Measured PLAN = new Measured(Measure.plan, null, "p", null);

	private final List<PlanVersion> saved = new ArrayList<>();

	private final List<Mark> marks = new ArrayList<>();

	private final List<Use> uses = new ArrayList<>();

	private void plan(Kind kind, Schedule schedule, List<DayOfWeek> weekdays, LocalDate from, LocalDate end,
			DayPart... parts) {
		int n = this.saved.size() + 1;
		this.saved.add(new PlanVersion("v" + n, "p", Action.version, from, null, kind, "Magnesium", null, null,
				kind == Kind.routine ? null : "g",
				kind == Kind.routine ? List.of() : List.of(new PlanVersion.Dose(from, 1)), schedule, weekdays, null,
				Stream.of(parts).map(part -> new Slot(part, null)).toList(), end,
				kind == Kind.routine ? List.of(new Step("a", "Wash"), new Step("b", "Cream")) : List.of(), MONDAY, "owner-sub",
				Instant.EPOCH.plusSeconds(n)));
	}

	private void daily(LocalDate from, LocalDate end, DayPart... parts) {
		plan(Kind.supplement, Schedule.daily, List.of(), from, end, parts);
	}

	private void mark(LocalDate day, DayPart part, MarkState state, Mark.StepMark... steps) {
		this.marks.add(new Mark("m-" + day + part, null, "p", "v1", day, part, state, List.of(steps),
				new MadeFor(Kind.supplement, "Magnesium", 1.0, "g", 1, null, null, List.of()), Instant.EPOCH, "owner-sub",
				Instant.EPOCH));
	}

	private static Mark.StepMark step(String id, MarkState state) {
		return new Mark.StepMark(id, state);
	}

	private Readings read(LocalDate today) {
		DaysUseCase days = Mockito.mock(DaysUseCase.class);
		PlansUseCase plans = Mockito.mock(PlansUseCase.class);
		BDDMockito.given(plans.known()).willReturn(Mono.just(KnownPlan.all(this.saved, today)));
		BDDMockito.given(days.days(MONDAY, today))
			.willReturn(Mono.just(new DaysUseCase.Days(today, "UTC", MONDAY, null, MONDAY.datesUntil(today.plusDays(1))
				.map(day -> CareDay.of(day, Plan.all(this.saved), this.marks, Use.standing(this.uses)))
				.toList())));
		return new PlanValues(days, plans).read(new ValueSource.Wanted(Set.of(PLAN), MONDAY, today, ZoneOffset.UTC))
			.block()
			.readings();
	}

	private Map<LocalDate, Double> values(LocalDate today) {
		return read(today).of(PLAN).values();
	}

	@Test
	void takenAsNeededItIsDoneOnADayWithAUse() {
		plan(Kind.medication, Schedule.need, List.of(), MONDAY, null);
		this.uses.add(new Use("u-1", null, "u", "p", "v1", MONDAY.plusDays(1), LocalTime.NOON, 1.0, "g", false,
				Instant.EPOCH, "owner-sub", Instant.EPOCH));

		assertThat(values(MONDAY.plusDays(2)))
			.isEqualTo(Map.of(MONDAY, 0.0, MONDAY.plusDays(1), 1.0, MONDAY.plusDays(2), 0.0));
	}

	@Test
	void aDayWithNothingDueIsNotDone() {
		plan(Kind.supplement, Schedule.days, List.of(DayOfWeek.MONDAY), MONDAY, null, DayPart.morning);
		mark(MONDAY, DayPart.morning, MarkState.done);

		assertThat(values(MONDAY.plusDays(1))).isEqualTo(Map.of(MONDAY, 1.0, MONDAY.plusDays(1), 0.0));
	}

	@Test
	void aDayWithSeveralItemsIsDoneWhenEveryOneIsAndUnknownWhileOneIsNotMarked() {
		daily(MONDAY, null, DayPart.morning, DayPart.evening);
		mark(MONDAY, DayPart.morning, MarkState.done);
		mark(MONDAY, DayPart.evening, MarkState.done);
		mark(MONDAY.plusDays(1), DayPart.morning, MarkState.done);
		mark(MONDAY.plusDays(2), DayPart.morning, MarkState.done);
		mark(MONDAY.plusDays(2), DayPart.evening, MarkState.skipped);
		mark(MONDAY.plusDays(3), DayPart.evening, MarkState.skipped);

		assertThat(values(MONDAY.plusDays(4)))
			.isEqualTo(Map.of(MONDAY, 1.0, MONDAY.plusDays(2), 0.0, MONDAY.plusDays(3), 0.0));
	}

	@Test
	void aRoutineSkippedByAStepIsNotDoneOnceEveryStepIsMarked() {
		plan(Kind.routine, Schedule.daily, List.of(), MONDAY, null, DayPart.morning);
		mark(MONDAY, DayPart.morning, MarkState.open, step("a", MarkState.done), step("b", MarkState.skipped));
		mark(MONDAY.plusDays(1), DayPart.morning, MarkState.open, step("a", MarkState.skipped), step("b", MarkState.open));
		mark(MONDAY.plusDays(2), DayPart.morning, MarkState.done, step("a", MarkState.done), step("b", MarkState.done));

		assertThat(values(MONDAY.plusDays(2))).isEqualTo(Map.of(MONDAY, 0.0, MONDAY.plusDays(2), 1.0));
	}

	@Test
	void theDaysBetweenALastDayAndALaterChangeAreUnknownAndNamedUntilItStarts() {
		LocalDate last = LocalDate.of(2026, 12, 6);
		LocalDate again = LocalDate.of(2026, 12, 28);
		daily(MONDAY, last, DayPart.morning);
		daily(again, null, DayPart.morning);
		MONDAY.datesUntil(last.plusDays(1)).forEach(day -> mark(day, DayPart.morning, MarkState.done));
		mark(again, DayPart.morning, MarkState.done);

		assertThat(values(again)).hasSize(8).containsKeys(MONDAY, last, again).doesNotContainValue(0.0);
		assertThat(read(last).stop(PLAN)).isNull();
		assertThat(read(last.plusDays(1)).stop(PLAN)).isEqualTo(StopReason.planEnded);
		assertThat(read(again.minusDays(1)).stop(PLAN)).isEqualTo(StopReason.planEnded);
		assertThat(read(again).stop(PLAN)).isNull();
	}

}
