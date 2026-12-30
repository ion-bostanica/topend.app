package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import app.topend.api.care.domain.PlanDraft.DoseDraft;
import app.topend.api.care.domain.PlanDraft.SlotDraft;
import app.topend.api.device.Refused;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The schedules (R90), dose steps (R31), changes (R91) and stops (R92), each on its own days. */
class PlanTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	private final List<PlanVersion> saved = new ArrayList<>();

	static PlanDraft vitamin(LocalDate from, double amount) {
		return new PlanDraft(from, "supplement", "Vitamin D", null, null, "µg", List.of(new DoseDraft(from, amount)),
				"daily", null, null, List.of(new SlotDraft("morning", null)), null, null);
	}

	static PlanDraft named(PlanDraft d, String name) {
		return new PlanDraft(d.from(), d.kind(), name, d.purpose(), d.note(), d.unit(), d.doses(), d.schedule(),
				d.weekdays(), d.every(), d.parts(), d.end(), d.steps());
	}

	static PlanDraft on(PlanDraft d, String schedule, List<String> weekdays, Integer every) {
		return new PlanDraft(d.from(), d.kind(), d.name(), d.purpose(), d.note(), d.unit(), d.doses(), schedule,
				weekdays, every == null ? null : every.doubleValue(), d.parts(), d.end(), d.steps());
	}

	static PlanDraft every(int days, LocalDate from, double amount) {
		return on(vitamin(from, amount), "every", null, days);
	}

	static PlanDraft course(LocalDate from, LocalDate end, DoseDraft... doses) {
		PlanDraft d = vitamin(from, 1);
		return new PlanDraft(from, d.kind(), d.name(), null, null, d.unit(), List.of(doses), d.schedule(), null, null,
				d.parts(), end, null);
	}

	private PlanVersion.Stamp stamp(LocalDate today) {
		int n = this.saved.size() + 1;
		return new PlanVersion.Stamp("v" + n, "p", today, "owner-sub", Instant.EPOCH.plusSeconds(n));
	}

	private Plan plan() {
		return Plan.of(this.saved).orElseThrow();
	}

	private Plan create(LocalDate today, PlanDraft draft) {
		this.saved.add(Plan.first(draft.version(stamp(today))));
		return plan();
	}

	private Plan change(LocalDate today, PlanDraft draft) {
		this.saved.add(plan().change(draft.version(stamp(today))));
		return plan();
	}

	private Plan stop(LocalDate today, LocalDate lastDay) {
		this.saved.add(plan().stop(lastDay, stamp(today)));
		return plan();
	}

	private static List<LocalDate> due(Plan plan, LocalDate from, LocalDate to) {
		return from.datesUntil(to.plusDays(1)).filter(date -> plan.dueOn(date).isPresent()).toList();
	}

	private static Double amount(Plan plan, LocalDate date) {
		return plan.dueOn(date).map(version -> version.amountOn(date)).orElse(null);
	}

	@Test
	void everyDayIsDueOnEachDayFromTheFirst() {
		LocalDate first = LocalDate.of(2026, 12, 1);

		assertThat(due(create(TODAY, vitamin(first, 50)), first.minusDays(5), first.plusDays(30))).hasSize(31)
			.startsWith(first)
			.endsWith(LocalDate.of(2026, 12, 31));
	}

	@Test
	void chosenWeekdaysAreDueOnThoseOnly() {
		LocalDate first = LocalDate.of(2026, 12, 1);
		Plan plan = create(TODAY, on(vitamin(first, 50), "days", List.of("SATURDAY", "WEDNESDAY"), null));

		assertThat(due(plan, first, first.plusDays(30))).extracting(LocalDate::getDayOfMonth)
			.containsExactly(2, 5, 9, 12, 16, 19, 23, 26, 30);
	}

	@Test
	void everyThreeDaysCrossesAMonthsEndAndAClockChange() {
		LocalDate first = LocalDate.of(2026, 10, 20);

		assertThat(due(create(TODAY, every(3, first, 50)), first, LocalDate.of(2026, 11, 7)))
			.extracting(date -> date.getMonthValue() + "/" + date.getDayOfMonth())
			.containsExactly("10/20", "10/23", "10/26", "10/29", "11/1", "11/4", "11/7");
	}

	@Test
	void asNeededIsNeverDueButInForce() {
		Plan plan = create(TODAY, on(vitamin(TODAY, 400), "need", null, null));

		assertThat(due(plan, TODAY, TODAY.plusDays(30))).isEmpty();
		assertThat(plan.versionOn(TODAY)).get().extracting(version -> version.amountOn(TODAY)).isEqualTo(400.0);
	}

	@Test
	void everyThreeDaysKeepsItsDaysAfterAChangeOfDose() {
		LocalDate first = TODAY.minusDays(9);
		create(first, every(3, first, 500));

		Plan plan = change(TODAY, every(3, TODAY.plusDays(1), 250));

		assertThat(due(plan, TODAY, TODAY.plusDays(7))).containsExactly(TODAY, TODAY.plusDays(3), TODAY.plusDays(6));
		assertThat(amount(plan, TODAY.plusDays(3))).isEqualTo(250);
		assertThat(plan.latest().countedFrom()).isEqualTo(first);

		plan = change(TODAY.plusDays(2), every(3, TODAY.plusDays(2), 100));
		assertThat(plan.latest().countedFrom()).isEqualTo(first);
	}

	@Test
	void anotherNumberOfDaysCountsFromTheChange() {
		LocalDate first = TODAY.minusDays(9);
		create(first, every(3, first, 500));

		Plan plan = change(TODAY, every(4, TODAY.plusDays(1), 500));

		assertThat(due(plan, TODAY, TODAY.plusDays(9))).containsExactly(TODAY, TODAY.plusDays(1), TODAY.plusDays(5),
				TODAY.plusDays(9));
	}

	@Test
	void theCountIsTakenFromTheVersionThatStaysNotFromAReplacedOne() {
		LocalDate first = TODAY.minusDays(9);
		create(first, every(3, first, 500));
		change(TODAY, every(4, TODAY.plusDays(5), 500));

		assertThat(change(TODAY, every(3, TODAY.plusDays(7), 250)).latest().countedFrom()).isEqualTo(first);
		assertThat(change(TODAY, every(4, TODAY.plusDays(8), 250)).latest().countedFrom())
			.isEqualTo(TODAY.plusDays(8));
	}

	@Test
	void aDoseStepHoldsFromItsDayAndTheLastDayIsDue() {
		LocalDate step = TODAY.plusDays(3);
		LocalDate end = TODAY.plusDays(6);
		Plan plan = create(TODAY, course(TODAY, end, new DoseDraft(TODAY, 10.0), new DoseDraft(step, 5.0)));

		assertThat(amount(plan, step.minusDays(1))).isEqualTo(10);
		assertThat(amount(plan, step)).isEqualTo(5);
		assertThat(amount(plan, step.plusDays(1))).isEqualTo(5);
		assertThat(amount(plan, end)).isEqualTo(5);
		assertThat(plan.dueOn(end.plusDays(1))).isEmpty();
		assertThat(plan.ended(end)).isFalse();
		assertThat(plan.ended(end.plusDays(1))).isTrue();
	}

	@Test
	void theDayBeforeAChangeKeepsTheOldVersionNameIncluded() {
		create(TODAY.minusDays(60), vitamin(TODAY.minusDays(60), 50));

		Plan plan = change(TODAY, named(vitamin(TODAY, 25), "Vitamin D3"));

		assertThat(plan.dueOn(TODAY.minusDays(1))).get().extracting(PlanVersion::name).isEqualTo("Vitamin D");
		assertThat(amount(plan, TODAY.minusDays(1))).isEqualTo(50);
		assertThat(plan.dueOn(TODAY)).get().extracting(PlanVersion::name).isEqualTo("Vitamin D3");
		assertThat(amount(plan, TODAY.plusDays(1))).isEqualTo(25);
		assertThat(plan.start()).isEqualTo(TODAY.minusDays(60));
	}

	@Test
	void aChangeReplacesThePlannedOneAndEveryVersionFromItsDayOn() {
		create(TODAY.minusDays(60), vitamin(TODAY.minusDays(60), 10));
		change(TODAY.minusDays(30), vitamin(TODAY.minusDays(30), 20));
		change(TODAY.minusDays(10), vitamin(TODAY.minusDays(10), 30));
		Plan planned = change(TODAY, vitamin(TODAY.plusDays(5), 40));
		assertThat(planned.versions()).extracting(PlanVersion::id).containsExactly("v1", "v2", "v3", "v4");

		assertThat(change(TODAY, vitamin(TODAY.plusDays(9), 50)).versions()).extracting(PlanVersion::id)
			.containsExactly("v1", "v2", "v3", "v5");
		assertThat(change(TODAY, vitamin(TODAY.minusDays(30), 60)).versions()).extracting(PlanVersion::id)
			.containsExactly("v1", "v6");
		assertThat(this.saved).hasSize(6);
	}

	@Test
	void aPlannedChangeThatHasStartedStays() {
		create(TODAY, vitamin(TODAY, 10));
		change(TODAY, vitamin(TODAY.plusDays(5), 20));

		assertThat(change(TODAY.plusDays(5), vitamin(TODAY.plusDays(7), 30)).versions())
			.extracting(PlanVersion::id)
			.containsExactly("v1", "v2", "v3");
	}

	@Test
	void aPlanThatHasNotStartedIsChangedAsAWhole() {
		create(TODAY, every(3, TODAY.plusDays(5), 10));

		Plan earlier = change(TODAY, every(3, TODAY.plusDays(2), 20));
		assertThat(earlier.start()).isEqualTo(TODAY.plusDays(2));
		assertThat(earlier.latest().countedFrom()).isEqualTo(TODAY.plusDays(2));
		assertThat(earlier.versions()).hasSize(1);

		Plan later = change(TODAY, every(3, TODAY.plusDays(9), 30));
		assertThat(later.start()).isEqualTo(TODAY.plusDays(9));
		assertThat(due(later, TODAY, TODAY.plusDays(12))).containsExactly(TODAY.plusDays(9), TODAY.plusDays(12));
	}

	@Test
	void aChangeBeforeTheFirstDayIsRefusedOnceThePlanHasStarted() {
		create(TODAY, vitamin(TODAY, 10));

		assertThatThrownBy(() -> change(TODAY, vitamin(TODAY.minusDays(1), 20))).isInstanceOf(Refused.class)
			.extracting(refused -> ((Refused) refused).code())
			.isEqualTo("from");
	}

	@Test
	void aStopTodayIsDueTodayAndEndedTomorrow() {
		create(TODAY.minusDays(9), vitamin(TODAY.minusDays(9), 50));

		Plan plan = stop(TODAY, TODAY);

		assertThat(due(plan, TODAY.minusDays(1), TODAY.plusDays(3))).containsExactly(TODAY.minusDays(1), TODAY);
		assertThat(plan.ended(TODAY)).isFalse();
		assertThat(plan.ended(TODAY.plusDays(1))).isTrue();
		assertThat(plan.latest().action()).isEqualTo(PlanVersion.Action.stop);
	}

	@Test
	void aStopLeavesOutDoseStepsAndThePlannedChangeAfterIt() {
		create(TODAY, course(TODAY, null, new DoseDraft(TODAY, 10.0), new DoseDraft(TODAY.plusDays(2), 5.0),
				new DoseDraft(TODAY.plusDays(8), 1.0)));
		change(TODAY, vitamin(TODAY.plusDays(6), 99));

		Plan plan = stop(TODAY, TODAY.plusDays(4));

		assertThat(plan.versions()).hasSize(1);
		assertThat(plan.latest().doses()).extracting(PlanVersion.Dose::amount).containsExactly(10.0, 5.0);
		assertThat(due(plan, TODAY, TODAY.plusDays(20))).hasSize(5).endsWith(TODAY.plusDays(4));
	}

	@Test
	void aStopAfterAPlannedChangeKeepsTheChange() {
		create(TODAY.minusDays(9), every(3, TODAY.minusDays(9), 10));
		change(TODAY, every(3, TODAY.plusDays(2), 20));

		Plan plan = stop(TODAY, TODAY.plusDays(6));

		assertThat(due(plan, TODAY, TODAY.plusDays(20))).containsExactly(TODAY, TODAY.plusDays(3), TODAY.plusDays(6));
		assertThat(amount(plan, TODAY)).isEqualTo(10);
		assertThat(amount(plan, TODAY.plusDays(3))).isEqualTo(20);
	}

	@Test
	void aStopBeforeTheFirstDayOrWithoutADayIsRefused() {
		create(TODAY, vitamin(TODAY.plusDays(3), 10));

		for (LocalDate lastDay : new LocalDate[] { TODAY, null }) {
			assertThatThrownBy(() -> stop(TODAY, lastDay)).isInstanceOf(Refused.class)
				.extracting(refused -> ((Refused) refused).code())
				.isEqualTo("lastDay");
		}
	}

	@Test
	void aRemovedPlanIsNoPlan() {
		create(TODAY, vitamin(TODAY, 10));
		this.saved.add(plan().removal(stamp(TODAY)));

		assertThat(Plan.of(this.saved)).isEmpty();
		assertThat(Plan.all(this.saved)).isEmpty();
		assertThat(Plan.of(List.of())).isEmpty();
	}

	@Test
	void aFirstDayInThePastIsDueSinceThen() {
		assertThat(due(create(TODAY, vitamin(TODAY.minusDays(20), 10)), TODAY.minusDays(30), TODAY)).hasSize(21);
	}

}
