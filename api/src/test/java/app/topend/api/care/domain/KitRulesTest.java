package app.topend.api.care.domain;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.List;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import static org.assertj.core.api.Assertions.assertThat;

/** The service lists what the approved drawing lists, for each of its invented plans over 60 days. */
class KitRulesTest {

	static final Path GOLDEN = Path.of("src/test/java/app/topend/api/care/domain/kit-due.json");

	static final Path KIT = Path.of("../docs/design/kit/step3/data.js");

	private final JsonNode golden = JsonMapper.shared().readTree(GOLDEN.toFile());

	@Test
	void theGoldenFileIsOfTheDrawingAsItIsNow() throws Exception {
		String now = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(KIT)));

		assertThat(this.golden.get("sha256").asString()).as("run kit-due.mjs again").isEqualTo(now);
	}

	@Test
	void everyInventedPlanIsDueOnTheDaysTheDrawingListsIt() {
		LocalDate today = LocalDate.parse(this.golden.get("today").asString());
		List<Plan> plans = items(this.golden.get("plans")).map(plan -> saved(plan, today)).toList();

		assertThat(plans).hasSize(12);
		assertThat(this.golden.get("days")).hasSize(60);
		for (JsonNode day : this.golden.get("days")) {
			LocalDate date = LocalDate.parse(day.get("date").asString());
			List<String> drawn = items(day.get("items")).map(KitRulesTest::line).toList();
			assertThat(due(plans, date)).as(date.toString()).containsExactlyElementsOf(drawn);
		}
	}

	private static List<String> due(List<Plan> plans, LocalDate date) {
		List<String> lines = new ArrayList<>();
		for (DayPart part : DayPart.values()) {
			for (Plan plan : plans) {
				plan.dueOn(date)
					.ifPresent(version -> version.parts()
						.stream()
						.filter(slot -> slot.part() == part)
						.forEach(slot -> lines.add(line(plan.id(), part.name(),
								slot.time() == null ? "" : slot.time().toString(), version.amountOn(date)))));
			}
		}
		return lines;
	}

	private static String line(JsonNode item) {
		return line(item.get(0).asString(), item.get(1).asString(), item.get(2).asString(),
				item.get(3).isNull() ? null : item.get(3).asDouble());
	}

	private static String line(String plan, String part, String time, Double amount) {
		return String.join(" ", plan, part, time, String.valueOf(amount));
	}

	private static Plan saved(JsonNode plan, LocalDate today) {
		JsonNode v = plan.get("versions").get(0);
		PlanDraft draft = new PlanDraft(day(v.get("from")), plan.get("kind").asString(), plan.get("name").asString(),
				plan.get("purpose").asString(), v.get("note").asString(), v.get("unit").asString(),
				items(v.get("doses")).map(dose -> new PlanDraft.DoseDraft(day(dose.get(0)), dose.get(1).asDouble()))
					.toList(),
				v.get("freq").asString(), items(v.get("days")).map(i -> DayOfWeek.of(i.asInt() + 1).name()).toList(),
				v.get("every").asDouble(),
				items(v.get("parts"))
					.map(part -> new PlanDraft.SlotDraft(part.get(0).asString(), part.get(1).asString()))
					.toList(),
				day(v.get("end")), items(v.get("steps"))
					.map(step -> new PlanVersion.Step(step.get(0).asString(), step.get(1).asString()))
					.toList());
		String id = plan.get("id").asString();
		PlanVersion first = Plan
			.first(draft.version(new PlanVersion.Stamp(id + "-1", id, today, "owner-sub", Instant.EPOCH)));
		return Plan.of(List.of(first)).orElseThrow();
	}

	private static LocalDate day(JsonNode text) {
		return text.asString().isEmpty() ? null : LocalDate.parse(text.asString());
	}

	private static Stream<JsonNode> items(JsonNode array) {
		return StreamSupport.stream(array.spliterator(), false);
	}

}
