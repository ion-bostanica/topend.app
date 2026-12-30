package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import app.topend.api.care.domain.KnownPlan.State;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class KnownPlanTest {

	static final LocalDate TODAY = PlanTest.TODAY;

	private final List<PlanVersion> saved = new ArrayList<>();

	private PlanVersion.Stamp stamp(String plan) {
		int n = this.saved.size() + 1;
		return new PlanVersion.Stamp("v" + n, plan, TODAY, "owner-sub", Instant.EPOCH.plusSeconds(n));
	}

	private void create(String plan, LocalDate from, String name) {
		this.saved.add(Plan.first(PlanTest.named(PlanTest.vitamin(from, 50), name).version(stamp(plan))));
	}

	private Plan plan(String id) {
		return Plan.all(this.saved).stream().filter(plan -> plan.id().equals(id)).findFirst().orElseThrow();
	}

	@Test
	void everyPlanIsKnownWithItsStateAlsoAfterItWasRemoved() {
		create("runs", TODAY.minusDays(5), "Vitamin D");
		create("later", TODAY.plusDays(5), "Zinc");
		create("over", TODAY.minusDays(9), "Iron");
		this.saved.add(plan("over").stop(TODAY.minusDays(1), stamp("over")));
		create("gone", TODAY.minusDays(9), "Creatine");
		this.saved.add(plan("gone").removal(stamp("gone")));

		assertThat(KnownPlan.all(this.saved, TODAY)).containsExactly(
				new KnownPlan("runs", "Vitamin D", Kind.supplement, TODAY.minusDays(5), null, List.of(), State.running),
				new KnownPlan("later", "Zinc", Kind.supplement, TODAY.plusDays(5), null, List.of(), State.running),
				new KnownPlan("over", "Iron", Kind.supplement, TODAY.minusDays(9), TODAY.minusDays(1), List.of(), State.ended),
				new KnownPlan("gone", "Creatine", Kind.supplement, TODAY.minusDays(9), null, List.of(), State.removed));
	}

	@Test
	void theDaysBetweenTheLastDayOfAVersionAndTheNextOneAreAGap() {
		create("again", TODAY.minusDays(20), "Iron");
		this.saved.add(plan("again").stop(TODAY.minusDays(10), stamp("again")));
		this.saved.add(plan("again").change(PlanTest.vitamin(TODAY.plusDays(3), 50).version(stamp("again"))));
		create("changed", TODAY.minusDays(20), "Zinc");
		this.saved.add(plan("changed").change(PlanTest.vitamin(TODAY, 100).version(stamp("changed"))));

		List<KnownPlan> known = KnownPlan.all(this.saved, TODAY);

		KnownPlan again = known.getFirst();
		assertThat(again.gaps()).containsExactly(new KnownPlan.Gap(TODAY.minusDays(9), TODAY.plusDays(2)));
		assertThat(again.state()).isEqualTo(State.running);
		assertThat(again.runsOn(TODAY.minusDays(10))).isTrue();
		assertThat(again.overOn(TODAY.minusDays(9))).isTrue();
		assertThat(again.overOn(TODAY.plusDays(2))).isTrue();
		assertThat(again.runsOn(TODAY.plusDays(3))).isTrue();
		assertThat(known.getLast().gaps()).isEmpty();
	}

}
