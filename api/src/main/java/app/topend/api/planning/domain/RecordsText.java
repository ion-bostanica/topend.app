package app.topend.api.planning.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Writes {@link PlanRecords} as plain lines, one record a line, each kind under its own heading. */
final class RecordsText {

	private final PlanRecords records;

	private final StringBuilder text = new StringBuilder();

	RecordsText(PlanRecords records) {
		this.records = records;
		this.text.append("Today is ").append(day(records.today())).append(".\n");
		Map<String, AimResult> labels = records.labels();
		part("Goals and habits a session can serve", labels.entrySet().stream().map(RecordsText::aim));
		part("Plan rules, the first counts most",
				records.rules()
					.stream()
					.map(rule -> (rule.checked() ? "must hold: " : "guidance: ") + line(rule.words())));
		part("Confirmed plan",
				records.confirmed().dates().stream().map(date -> confirmed(date, labels)));
		part("Day types in the settings, for days without a plan", week());
		part("Fasting windows, every week",
				records.fixed()
					.fasts()
					.stream()
					.map(fast -> name(fast.day()) + " from " + fast.start() + " for " + fast.hours() + " hours"));
		part("Weigh-ins, last " + PlanRecords.LONG + " days",
				records.weighIns().stream().map(weighed -> day(weighed.date()) + ": " + number(weighed.kg()) + " kg"));
		part("Nights by the day they ended on, last " + PlanRecords.SHORT + " days",
				records.nights().stream().map(RecordsText::night));
		part("Recorded activities, last " + PlanRecords.LONG + " days",
				records.activities().stream().map(RecordsText::activity));
		part("Food totals and targets, last " + PlanRecords.SHORT + " days", records.food().stream().map(this::food));
	}

	private void part(String heading, Stream<String> lines) {
		List<String> all = lines.toList();
		this.text.append('\n').append(heading).append(":\n");
		(all.isEmpty() ? List.of("none") : all).forEach(line -> this.text.append("- ").append(line).append('\n'));
	}

	private static String aim(Map.Entry<String, AimResult> labelled) {
		AimResult aim = labelled.getValue();
		return labelled.getKey() + ", " + aim.aim().kind() + " \"" + line(aim.name()) + "\": " + line(aim.asks())
				+ ". Result: " + line(aim.result());
	}

	private String confirmed(LocalDate date, Map<String, AimResult> labels) {
		List<PlannedSession> sessions = this.records.confirmed().on(date);
		return day(date) + ", " + this.records.confirmed().type(date) + ": " + (sessions.isEmpty() ? "no session"
				: sessions.stream()
					.map(session -> session.start() + " " + line(session.kind()) + ", " + session.minutes() + " min, "
							+ session.effort() + ", for " + label(session.aim(), labels))
					.collect(Collectors.joining("; ")));
	}

	private static String label(Aim aim, Map<String, AimResult> labels) {
		return labels.entrySet()
			.stream()
			.filter(each -> each.getValue().aim().equals(aim))
			.map(Map.Entry::getKey)
			.findFirst()
			.orElse("another goal or habit");
	}

	private Stream<String> week() {
		List<DayType> week = this.records.fixed().week();
		return Stream.of(DayOfWeek.values()).map(day -> name(day) + ": " + week.get(day.ordinal()));
	}

	private static String night(Slept night) {
		List<String> parts = new ArrayList<>();
		parts.add(clock(night.from()) + " to " + clock(night.to()));
		add(parts, "deep ", night.deepMin(), " min");
		add(parts, "light ", night.lightMin(), " min");
		add(parts, "REM ", night.remMin(), " min");
		add(parts, "awake ", night.awakeMin(), " min");
		add(parts, "sleep score ", night.score(), " of 100");
		add(parts, "naps ", night.napMin(), " min");
		add(parts, "heart rate variability ", night.hrvMs(), " ms");
		if (night.hrvLow() != null && night.hrvHigh() != null) {
			parts.add("usual range " + night.hrvLow() + " to " + night.hrvHigh() + " ms");
		}
		add(parts, "Body Battery at bedtime ", night.batteryAtBedtime(), "");
		add(parts, "Body Battery on waking ", night.batteryOnWaking(), "");
		add(parts, "resting heart rate ", night.restingHeartRate(), "");
		return day(night.date()) + ": " + String.join(", ", parts);
	}

	private static String activity(Trained activity) {
		List<String> parts = new ArrayList<>();
		parts.add(clock(activity.start().toLocalTime()) + " " + line(activity.kind()));
		add(parts, "", activity.seconds() == null ? null : activity.seconds() / 60.0, " min");
		add(parts, "", activity.meters() == null ? null : activity.meters() / 1000, " km");
		add(parts, "", activity.kcal(), " kcal");
		add(parts, "average heart rate ", activity.averageHeartRate(), "");
		add(parts, "highest heart rate ", activity.highestHeartRate(), "");
		add(parts, "load ", activity.load(), "");
		add(parts, "aerobic effect ", activity.aerobicEffect(), "");
		add(parts, "anaerobic effect ", activity.anaerobicEffect(), "");
		return day(activity.start().toLocalDate()) + ": " + String.join(", ", parts);
	}

	private String food(Food food) {
		String so = food.date().equals(this.records.today()) ? "eaten so far " : "eaten ";
		return day(food.date()) + ", " + food.type() + " day: "
				+ (food.eaten() == null ? "no meal saved" : so + sum(food.eaten())) + "; target " + sum(food.target());
	}

	private static String sum(Food.Sum sum) {
		return number(sum.kcal()) + " kcal, protein " + number(sum.proteinG()) + " g, carbohydrate "
				+ number(sum.carbsG()) + " g, fat " + number(sum.fatG()) + " g";
	}

	private static void add(List<String> parts, String before, Number value, String after) {
		if (value != null) {
			parts.add(before + number(value.doubleValue()) + after);
		}
	}

	private static String number(double value) {
		return BigDecimal.valueOf(value).setScale(1, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString();
	}

	private static LocalTime clock(LocalTime time) {
		return time.truncatedTo(ChronoUnit.MINUTES);
	}

	static String day(LocalDate date) {
		return name(date.getDayOfWeek()) + " " + date;
	}

	private static String name(DayOfWeek day) {
		return day.getDisplayName(TextStyle.FULL, Locale.ENGLISH);
	}

	/** What was typed stays on its own line, so it cannot pass for another record. */
	static String line(String typed) {
		return typed.replaceAll("[\\s\\p{Cntrl}\\u2028\\u2029]+", " ").strip();
	}

	@Override
	public String toString() {
		return this.text.toString();
	}

}
