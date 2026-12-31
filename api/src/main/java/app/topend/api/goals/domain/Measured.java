package app.topend.api.goals.domain;

import java.util.Map;
import java.util.Objects;

import app.topend.api.device.DeviceIds;
import app.topend.api.device.Refused;

/**
 * What a goal or habit is about, fixed when it is made (R131). The form names training as one measure
 * with its kind and its way of counting; saved it is one of the five training measures.
 *
 * @param kind the kind of training as the watch names it, or {@link #ANY_KIND}; null for the rest
 * @param plan the id of the plan or routine; null for the rest
 * @param unit the unit of a typed number, or null
 */
public record Measured(Measure measure, String kind, String plan, String unit) {

	public static final String TRAINING = "training";

	public static final String ANY_KIND = "any";

	private static final Map<String, Measure> HOW = Map.of("sessions", Measure.trainingSessions, "minutes",
			Measure.trainingMinutes, "km", Measure.trainingKm, "kcal", Measure.trainingKcal, "load",
			Measure.trainingLoad);

	private static final int KIND = 64;

	private static final int UNIT = 20;

	private static final int MINUTES_A_DAY = 24 * 60;

	/** The fields as the form sends them, unchecked. */
	public record Draft(String measure, String kind, String how, String plan, String unit) {

		Measured checked() {
			if (TRAINING.equals(this.measure)) {
				String checkedKind = Fields.required(this.kind, KIND, "kind");
				if (this.how == null || !HOW.containsKey(this.how)) {
					throw new Refused("how");
				}
				return new Measured(HOW.get(this.how), checkedKind, null, null);
			}
			Measure checked = Fields.oneOf(Measure.values(), this.measure, "measure");
			if (checked.training()) {
				throw new Refused("measure");
			}
			if (checked == Measure.plan) {
				DeviceIds.check(this.plan, "plan");
			}
			return new Measured(checked, null, checked == Measure.plan ? this.plan : null,
					checked == Measure.typed ? Fields.optional(this.unit, UNIT, "unit") : null);
		}

	}

	/** The fields of a form, checked; refused with the code of the first that cannot be. */
	public static Measured of(Draft draft) {
		return draft.checked();
	}

	/** Not named as a getter, which the export would take for a field. */
	public boolean trains() {
		return this.measure.training();
	}

	/** Whether training of {@code trained} counts for it. */
	public boolean isOfKind(String trained) {
		return ANY_KIND.equals(this.kind) || this.kind != null && this.kind.equals(trained);
	}

	/** The measure as the form names it. */
	public String name() {
		return this.measure.training() ? TRAINING : this.measure.name();
	}

	/** What training is counted in, as the form names it; null for the rest. */
	public String how() {
		return HOW.entrySet()
			.stream()
			.filter(how -> how.getValue() == this.measure)
			.map(Map.Entry::getKey)
			.findFirst()
			.orElse(null);
	}

	/**
	 * Refuses a change that names another measure; one that names none keeps it. As in a new one, a field
	 * that does not belong to the measure is left out.
	 */
	void requireKeptBy(Draft change) {
		requireSame(change.measure(), name(), "measure");
		if (trains()) {
			requireSame(change.kind(), this.kind, "kind");
			requireSame(change.how(), how(), "how");
		}
		if (this.measure == Measure.plan) {
			requireSame(change.plan(), this.plan, "plan");
		}
		if (this.measure == Measure.typed) {
			requireSame(change.unit(), this.unit, "unit");
		}
	}

	private static void requireSame(String sent, String saved, String code) {
		if (sent != null && !sent.strip().equals(Objects.requireNonNullElse(saved, ""))) {
			throw new Refused(code);
		}
	}

	/** {@code value} when the measure can have it, else refused. */
	Double checked(Double value, String code) {
		if (value == null || !Double.isFinite(value) || !canBe(value)) {
			throw new Refused(code);
		}
		return value;
	}

	private boolean canBe(double value) {
		return switch (this.measure) {
			case typed, energyBalance -> true;
			case bedtime, wakeTime -> value >= 0 && value < MINUTES_A_DAY;
			default -> value >= 0;
		};
	}

	/** Whether a habit can ask for an amount of it over the week (R138). */
	boolean addsUp() {
		return switch (this.measure) {
			case energy, protein, carbs, fat -> true;
			default -> this.measure.training();
		};
	}

	/** Whether the owner can add a session by hand, which has minutes and nothing else (R141). */
	public boolean takesSessions() {
		return this.measure == Measure.trainingSessions || this.measure == Measure.trainingMinutes;
	}

	/** What to call it where the owner gave it no name. */
	String words() {
		return switch (this.measure) {
			case weight -> "Body weight";
			case energy -> "Energy";
			case energyBalance -> "Energy over or under the target";
			case protein -> "Protein";
			case carbs -> "Carbohydrate";
			case fat -> "Fat";
			case sleep -> "Sleep";
			case bedtime -> "Bedtime";
			case wakeTime -> "Wake time";
			case sleepScore -> "Sleep score";
			case naps -> "Naps";
			case heartRateVariability -> "Heart rate variability";
			case restingHeartRate -> "Resting heart rate";
			case bodyBattery -> "Body Battery on waking";
			case trainingSessions, trainingMinutes, trainingKm, trainingKcal, trainingLoad ->
				ANY_KIND.equals(this.kind) ? "Any training" : this.kind;
			case plan -> "A plan or routine";
			case typed -> "A number of my own";
			case tick -> "A habit you tick";
		};
	}

}
