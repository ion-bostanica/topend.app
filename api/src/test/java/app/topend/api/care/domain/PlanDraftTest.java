package app.topend.api.care.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.stream.Stream;

import app.topend.api.care.domain.PlanVersion.Stamp;
import app.topend.api.device.Refused;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Every limit of the drawn form, sent as the app sends it. */
class PlanDraftTest {

	static final JsonMapper JSON = JsonMapper.shared();

	static final Stamp STAMP = new Stamp("v1", "p", LocalDate.of(2026, 12, 23), "owner-sub", Instant.EPOCH);

	static final String MEDICATION = """
			{"from": "2026-12-23", "kind": "medication", "name": " Prednisolone ", "purpose": "Course", "note": "",
			 "unit": "mg", "doses": [{"day": "2026-12-23", "amount": 10}, {"day": "2026-12-27", "amount": 5}],
			 "schedule": "daily", "weekdays": [], "every": 3, "parts": [{"part": "bedtime", "time": ""},
			 {"part": "morning", "time": "07:30"}], "end": "2026-12-30", "steps": []}""";

	static final String ROUTINE = """
			{"from": "2026-12-23", "kind": "routine", "name": "Foot care", "schedule": "days",
			 "weekdays": ["SATURDAY", "WEDNESDAY"], "parts": [{"part": "evening"}],
			 "steps": [{"id": "s1", "text": "Soak"}, {"id": "s2", "text": " File "}]}""";

	private static PlanDraft draft(String base, String changes) {
		ObjectNode node = (ObjectNode) JSON.readTree(base);
		((ObjectNode) JSON.readTree(changes)).properties()
			.forEach((Map.Entry<String, tools.jackson.databind.JsonNode> field) -> node.set(field.getKey(),
					field.getValue()));
		return JSON.treeToValue(node, PlanDraft.class);
	}

	@Test
	void aMedicationIsSavedAsTheFormHoldsIt() {
		PlanVersion saved = draft(MEDICATION, "{}").version(STAMP);

		assertThat(saved.name()).isEqualTo("Prednisolone");
		assertThat(saved.note()).isNull();
		assertThat(saved.every()).isNull();
		assertThat(saved.doses()).extracting(PlanVersion.Dose::amount).containsExactly(10.0, 5.0);
		assertThat(saved.parts()).extracting(PlanVersion.Slot::part).containsExactly(DayPart.morning, DayPart.bedtime);
		assertThat(saved.parts().getFirst().time()).hasToString("07:30");
		assertThat(saved.parts().getLast().time()).isNull();
		assertThat(saved.end()).isEqualTo("2026-12-30");
	}

	@Test
	void aRoutineKeepsItsStepsInOrderAndHasNoDose() {
		PlanVersion saved = draft(ROUTINE, "{\"unit\": \"mg\", \"doses\": [{\"day\": \"2026-12-23\", \"amount\": 1}]}")
			.version(STAMP);

		assertThat(saved.steps()).containsExactly(new PlanVersion.Step("s1", "Soak"), new PlanVersion.Step("s2", "File"));
		assertThat(saved.unit()).isNull();
		assertThat(saved.doses()).isEmpty();
		assertThat(saved.weekdays()).hasToString("[WEDNESDAY, SATURDAY]");
	}

	@Test
	void anAsNeededPlanHasOneDoseAndNoPartOfTheDay() {
		PlanVersion saved = draft(MEDICATION, "{\"schedule\": \"need\"}").version(STAMP);

		assertThat(saved.doses()).hasSize(1);
		assertThat(saved.parts()).isEmpty();
	}

	@ParameterizedTest
	@CsvSource({ "2", "90" })
	void theLimitsThemselvesAreAccepted(int every) {
		String changes = "{\"schedule\": \"every\", \"every\": " + every + ", \"name\": \"" + "n".repeat(80) + "\"}";

		assertThat(draft(MEDICATION, changes).version(STAMP).every()).isEqualTo(every);
	}

	static Stream<String[]> refused() {
		String step = "{\"doses\": [{\"day\": \"2026-12-23\", \"amount\": 10}, %s]}";
		return Stream.of(new String[] { "kind", "{\"kind\": \"vitamin\"}" }, new String[] { "name", "{\"name\": \" \"}" },
				new String[] { "name", "{\"name\": null}" },
				new String[] { "name", "{\"name\": \"" + "n".repeat(81) + "\"}" },
				new String[] { "purpose", "{\"purpose\": \"" + "n".repeat(81) + "\"}" },
				new String[] { "note", "{\"note\": \"" + "n".repeat(81) + "\"}" },
				new String[] { "unit", "{\"unit\": \"spoon\"}" }, new String[] { "unit", "{\"unit\": null}" },
				new String[] { "amount", "{\"doses\": []}" }, new String[] { "amount", "{\"doses\": null}" },
				new String[] { "amount", "{\"doses\": [{\"day\": \"2026-12-23\", \"amount\": 0}]}" },
				new String[] { "amount", "{\"doses\": [{\"day\": \"2026-12-23\", \"amount\": \"\"}]}" },
				new String[] { "amount", "{\"doses\": [{\"day\": \"2026-12-23\", \"amount\": -1}]}" },
				new String[] { "doses", "{\"doses\": [{\"day\": \"2026-12-24\", \"amount\": 10}]}" },
				new String[] { "doses", step.formatted("{\"day\": \"2026-12-23\", \"amount\": 5}") },
				new String[] { "doses", step.formatted("{\"day\": \"2026-12-31\", \"amount\": 5}") },
				new String[] { "doses", step.formatted("{\"day\": \"\", \"amount\": 5}") },
				new String[] { "doses", step.formatted("{\"day\": \"2026-12-25\", \"amount\": 0}") },
				new String[] { "doses",
						step.formatted("{\"day\": \"2026-12-25\", \"amount\": 5}, {\"day\": \"2026-12-25\", \"amount\": 4}") },
				new String[] { "schedule", "{\"schedule\": \"monthly\"}" },
				new String[] { "weekdays", "{\"schedule\": \"days\"}" },
				new String[] { "weekdays", "{\"schedule\": \"days\", \"weekdays\": [\"Wed\"]}" },
				new String[] { "every", "{\"schedule\": \"every\", \"every\": 1}" },
				new String[] { "every", "{\"schedule\": \"every\", \"every\": 91}" },
				new String[] { "every", "{\"schedule\": \"every\", \"every\": 2.5}" },
				new String[] { "every", "{\"schedule\": \"every\", \"every\": null}" },
				new String[] { "parts", "{\"parts\": []}" }, new String[] { "parts", "{\"parts\": [{\"part\": \"noon\"}]}" },
				new String[] { "parts", "{\"parts\": [{\"part\": \"morning\"}, {\"part\": \"morning\"}]}" },
				new String[] { "parts", "{\"parts\": [{\"part\": \"morning\", \"time\": \"25:00\"}]}" },
				new String[] { "from", "{\"from\": null}" }, new String[] { "from", "{\"from\": \"0001-01-01\"}" },
				new String[] { "end", "{\"end\": \"2026-12-22\"}" });
	}

	@ParameterizedTest
	@MethodSource("refused")
	void eachRefusedFieldHasItsOwnCode(String code, String changes) {
		assertRefused(code, draft(MEDICATION, changes));
	}

	@ParameterizedTest
	@CsvSource(delimiter = '|', value = { "[]", "null", "[{\"id\": \"s1\", \"text\": \" \"}]", "[{\"text\": \"Soak\"}]",
			"[{\"id\": \"s1\", \"text\": \"Soak\"}, {\"id\": \"s1\", \"text\": \"File\"}]" })
	void aRoutineNeedsStepsWithIdsAndWords(String steps) {
		assertRefused("steps", draft(ROUTINE, "{\"steps\": " + steps + "}"));
	}

	private static void assertRefused(String code, PlanDraft draft) {
		assertThatThrownBy(() -> draft.version(STAMP)).isInstanceOf(Refused.class)
			.extracting(refused -> ((Refused) refused).code())
			.isEqualTo(code);
	}

}
