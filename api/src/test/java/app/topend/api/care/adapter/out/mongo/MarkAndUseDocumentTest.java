package app.topend.api.care.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.MadeFor;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.Use;
import org.bson.Document;
import org.junit.jupiter.api.Test;
import org.springframework.data.mongodb.core.convert.MappingMongoConverter;

import static org.assertj.core.api.Assertions.assertThat;

/** The stored shape of docs/dbml/care.dbml, without a database. */
class MarkAndUseDocumentTest {

	static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

	static final Instant NOW = Instant.parse("2026-12-23T12:20:00Z");

	private final MappingMongoConverter converter = PlanVersionDocumentTest.converter();

	@Test
	void aMarkReadsBackAsItWasSavedWhateverItsStepsAreCalled() {
		MadeFor madeFor = new MadeFor(Kind.routine, "Skin care", null, null, 1, LocalTime.of(7, 30), "Slowly",
				List.of(new PlanVersion.Step("a.b$", "Cleanse")));
		Mark mark = new Mark("m2", "m1", "skm", "skm-1", TODAY, DayPart.morning, MarkState.done,
				List.of(new Mark.StepMark("a.b$", MarkState.done)), madeFor, NOW, "owner-sub", NOW);

		Document written = new Document();
		this.converter.write(mark, written);

		assertThat(written).containsEntry("_id", "m2").containsEntry("after", "m1").containsKeys("madeFor", "savedAt");
		assertThat(this.converter.read(Mark.class, written)).isEqualTo(mark);
	}

	@Test
	void aUseReadsBackAsItWasSaved() {
		Use use = new Use("u-1", null, "u", "ibu", "ibu-1", TODAY, LocalTime.of(9, 10), 400.0, "mg", false, NOW,
				"owner-sub", NOW);

		Document written = new Document();
		this.converter.write(use, written);

		assertThat(written).containsEntry("_id", "u-1").containsEntry("useId", "u").containsKey("savedAt");
		assertThat(this.converter.read(Use.class, written)).isEqualTo(use);
	}

}
