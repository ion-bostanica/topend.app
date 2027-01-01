package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import app.topend.api.planning.domain.Written.BuiltFrom;

/**
 * Every record a plan is built from, and no field beside them (R163). What goes to the AI provider is
 * made from it alone.
 *
 * @param aims the active goals and habits that may be sent, in the owner's order
 * @param weighIns of the last {@link #LONG} days
 * @param nights of the last {@link #SHORT} days
 * @param activities of the last {@link #LONG} days
 * @param food each of the last {@link #SHORT} days
 * @param rules in the owner's order, guidance among them
 * @param confirmed without the reasons of its sessions, which can name an erased record
 */
public record PlanRecords(LocalDate today, List<AimResult> aims, List<Weighed> weighIns, List<Slept> nights,
		List<Trained> activities, List<Food> food, Fixed fixed, List<KeptRule> rules, Days confirmed) {

	/** Days of nights and food, today among them. */
	public static final int SHORT = 14;

	/** Days of activities and weigh-ins, today among them. */
	public static final int LONG = 28;

	public PlanRecords {
		confirmed = confirmed.training();
	}

	/** The goals and habits by the short label that stands for each: g1, g2, h1. */
	public Map<String, AimResult> labels() {
		Map<String, AimResult> labels = new LinkedHashMap<>();
		int goals = 0;
		int habits = 0;
		for (AimResult aim : this.aims) {
			labels.put(aim.aim().kind() == Aim.Kind.goal ? "g" + ++goals : "h" + ++habits, aim);
		}
		return labels;
	}

	/** Each kind with the days it reaches back, 0 for one that is taken as it is now, and its number (R165). */
	public List<BuiltFrom> sources() {
		return List.of(new BuiltFrom("goals", 0, count(Aim.Kind.goal)), new BuiltFrom("habits", 0, count(Aim.Kind.habit)),
				new BuiltFrom("weighIns", LONG, this.weighIns.size()),
				new BuiltFrom("nights", SHORT, this.nights.size()),
				new BuiltFrom("activities", LONG, this.activities.size()),
				new BuiltFrom("food", SHORT, (int) this.food.stream().filter(day -> day.eaten() != null).count()),
				new BuiltFrom("dayTypes", 0, this.fixed.week().size()),
				new BuiltFrom("fastingWindows", 0, this.fixed.fasts().size()),
				new BuiltFrom("rules", 0, this.rules.size()),
				new BuiltFrom("confirmed", 0, this.confirmed.dates().size()));
	}

	private int count(Aim.Kind kind) {
		return (int) this.aims.stream().filter(aim -> aim.aim().kind() == kind).count();
	}

	/** The records as the AI reads them. */
	public String text() {
		return new RecordsText(this).toString();
	}

}
