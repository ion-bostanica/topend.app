package app.topend.api.care.adapter.in.web;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.care.application.port.in.PlansUseCase;
import app.topend.api.care.domain.DayPart;
import app.topend.api.care.domain.Kind;
import app.topend.api.care.domain.Plan;
import app.topend.api.care.domain.PlanDraft;
import app.topend.api.care.domain.PlanVersion;
import app.topend.api.care.domain.Refused;
import app.topend.api.care.domain.Schedule;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * Plans and routines (R30 to R32, R90 to R92). The author of every record is the signed-in owner,
 * never a field of the body (R7).
 */
@RestController
public class PlansController {

	private final PlansUseCase plans;

	public PlansController(PlansUseCase plans) {
		this.plans = plans;
	}

	@GetMapping("/care/plans")
	public Mono<PlansAnswer> plans() {
		return this.plans.plans()
			.map(all -> new PlansAnswer(all.today(), all.zone(),
					all.plans().stream().map(plan -> PlanAnswer.of(plan, all.today())).toList()));
	}

	@PostMapping(value = "/care/plans", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> create(@RequestBody NewPlan plan, Authentication owner) {
		return answer(this.plans.create(plan.id(), plan.versionId(), plan.version(), owner.getName()));
	}

	@PostMapping(value = "/care/plans/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> change(@PathVariable String id, @RequestBody Change change,
			Authentication owner) {
		return answer(this.plans.change(id, change.versionId(), change.version(), owner.getName()));
	}

	@PostMapping(value = "/care/plans/{id}/stop", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<SavedAnswer>> stop(@PathVariable String id, @RequestBody Stop stop,
			Authentication owner) {
		return answer(this.plans.stop(id, stop.versionId(), stop.lastDay(), owner.getName()));
	}

	@DeleteMapping("/care/plans/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable String id, @RequestParam String versionId, Authentication owner) {
		return this.plans.remove(id, versionId, owner.getName());
	}

	private static Mono<ResponseEntity<SavedAnswer>> answer(Mono<PlansUseCase.Saved> saving) {
		return saving.map(saved -> ResponseEntity.status(saved.repeated() ? HttpStatus.OK : HttpStatus.CREATED)
			.body(new SavedAnswer(saved.planId(), saved.versionId())));
	}

	@ExceptionHandler(Refused.class)
	@ResponseStatus(HttpStatus.UNPROCESSABLE_CONTENT)
	Problem refused(Refused refused) {
		return new Problem(refused.code());
	}

	@ExceptionHandler(PlansUseCase.NoZone.class)
	@ResponseStatus(HttpStatus.CONFLICT)
	Problem noZone() {
		return new Problem("noZone");
	}

	record NewPlan(String id, String versionId, PlanDraft version) {
	}

	record Change(String versionId, PlanDraft version) {
	}

	record Stop(String versionId, LocalDate lastDay) {
	}

	record Problem(String code) {
	}

	record SavedAnswer(String id, String versionId) {
	}

	record PlansAnswer(LocalDate today, String zone, List<PlanAnswer> plans) {
	}

	/** Name, kind and purpose are those of the version saved last, a planned change included. */
	record PlanAnswer(String id, Kind kind, String name, String purpose, LocalDate start, boolean ended,
			List<VersionAnswer> versions) {

		static PlanAnswer of(Plan plan, LocalDate today) {
			PlanVersion latest = plan.latest();
			return new PlanAnswer(plan.id(), latest.kind(), latest.name(), latest.purpose(), plan.start(),
					plan.ended(today), plan.versions().stream().map(VersionAnswer::of).toList());
		}

	}

	record VersionAnswer(String versionId, LocalDate from, LocalDate countedFrom, Kind kind, String name,
			String purpose, String note, String unit, List<PlanVersion.Dose> doses, Schedule schedule,
			List<DayOfWeek> weekdays, Integer every, List<SlotAnswer> parts, LocalDate end,
			List<PlanVersion.Step> steps) {

		static VersionAnswer of(PlanVersion version) {
			return new VersionAnswer(version.id(), version.from(), version.countedFrom(), version.kind(),
					version.name(), version.purpose(), version.note(), version.unit(), version.doses(),
					version.schedule(), version.weekdays(), version.every(),
					version.parts().stream().map(SlotAnswer::of).toList(), version.end(), version.steps());
		}

	}

	/** The time as the form's time field writes it, such as 07:30. */
	record SlotAnswer(DayPart part, String time) {

		static SlotAnswer of(PlanVersion.Slot slot) {
			return new SlotAnswer(slot.part(), slot.time() == null ? null : slot.time().toString());
		}

	}

}
