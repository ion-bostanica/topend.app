package app.topend.api.care.adapter.in.web;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import app.topend.api.care.application.port.in.DaysUseCase;
import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.MadeFor;
import app.topend.api.care.domain.Mark;
import app.topend.api.care.domain.MarkDraft;
import app.topend.api.care.domain.MarkState;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.Schedule;
import app.topend.api.care.domain.Use;
import app.topend.api.care.domain.UseDraft;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * The days, their marks and the logged uses (R33, R34, R93, R94, R97, R98, R100). The author of every
 * record is the signed-in owner, never a field of the body (R7).
 */
@RestController
public class DaysController {

	static final int MAX_DAYS = 31;

	private final DaysUseCase days;

	public DaysController(DaysUseCase days) {
		this.days = days;
	}

	/** At most {@link #MAX_DAYS} days; a missing profile is named before a range that is too long. */
	@GetMapping("/care/days")
	public Mono<DaysAnswer> days(@RequestParam LocalDate from, @RequestParam LocalDate to) {
		if (ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) {
			return this.days.days(from, from).then(Mono.error(DaysUseCase.BadRange::new));
		}
		return this.days.days(from, to)
			.map(all -> new DaysAnswer(all.today(), all.zone(), all.firstDay(), all.next(),
					all.days().stream().map(DayAnswer::of).toList()));
	}

	@PostMapping(value = "/care/marks", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> mark(@RequestBody MarkDraft mark, Authentication owner) {
		return answer(mark.id(), this.days.mark(mark, owner.getName()));
	}

	@PostMapping(value = "/care/uses", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> use(@RequestBody UseDraft use, Authentication owner) {
		return answer(use.id(), this.days.use(use, owner.getName()));
	}

	private static Mono<ResponseEntity<SavedAnswer>> answer(String id, Mono<Boolean> saving) {
		return saving.map(repeated -> ResponseEntity.status(repeated ? HttpStatus.OK : HttpStatus.CREATED)
			.body(new SavedAnswer(id)));
	}

	private static String clock(LocalTime time) {
		return time == null ? null : time.toString();
	}

	record SavedAnswer(String id) {
	}

	record DaysAnswer(LocalDate today, String zone, LocalDate firstDay, DaysUseCase.Next next, List<DayAnswer> days) {
	}

	record DayAnswer(LocalDate date, List<ItemAnswer> items, List<AsNeededAnswer> asNeeded) {

		static DayAnswer of(CareDay day) {
			return new DayAnswer(day.date(), day.items().stream().map(ItemAnswer::of).toList(),
					day.asNeeded().stream().map(AsNeededAnswer::of).toList());
		}

	}

	record ItemAnswer(String plan, String versionId, Kind kind, String name, Double amount, String unit, DayPart part,
			int parts, String time, String note, List<PlanVersion.Step> steps, MarkAnswer mark) {

		static ItemAnswer of(CareDay.Item item) {
			MadeFor made = item.madeFor();
			return new ItemAnswer(item.planId(), item.versionId(), made.kind(), made.name(), made.amount(),
					made.unit(), item.part(), made.parts(), clock(made.time()), made.note(), made.steps(),
					item.mark() == null ? null : MarkAnswer.of(item.mark()));
		}

	}

	/** The state of each step by its id. */
	record MarkAnswer(String id, MarkState state, Map<String, MarkState> steps, Instant madeAt) {

		static MarkAnswer of(Mark mark) {
			Map<String, MarkState> steps = new LinkedHashMap<>();
			mark.steps().forEach(step -> steps.put(step.id(), step.state()));
			return new MarkAnswer(mark.id(), mark.state(), steps, mark.madeAt());
		}

	}

	record AsNeededAnswer(String plan, String versionId, Kind kind, String name, Double amount, String unit,
			List<PlanVersion.Step> steps, boolean offered, NotOffered notOffered, LastUse lastUse,
			List<UseAnswer> uses) {

		static AsNeededAnswer of(CareDay.AsNeeded entry) {
			PlanVersion version = entry.version();
			return new AsNeededAnswer(entry.planId(), version.id(), version.kind(), version.name(),
					entry.amount(), version.unit(), version.steps(), entry.offered(),
					entry.offered() ? null : NotOffered.of(version),
					entry.lastUse() == null ? null
							: new LastUse(entry.lastUse().date(), clock(entry.lastUse().time())),
					entry.uses().stream().map(UseAnswer::of).toList());
		}

	}

	/** Why no use is taken: the last day has passed, or the plan is due on a schedule now. */
	record NotOffered(String reason, LocalDate lastDay, Schedule schedule, List<DayOfWeek> weekdays, Integer every) {

		static NotOffered of(PlanVersion version) {
			return version.schedule() == Schedule.need
					? new NotOffered("ended", version.end(), null, List.of(), null)
					: new NotOffered("scheduled", null, version.schedule(), version.weekdays(), version.every());
		}

	}

	record LastUse(LocalDate date, String time) {
	}

	record UseAnswer(String useId, String id, String time, Double amount, String unit) {

		static UseAnswer of(Use use) {
			return new UseAnswer(use.useId(), use.id(), clock(use.time()), use.amount(), use.unit());
		}

	}

}
