package app.topend.api.goals.adapter.in.web;

import app.topend.api.goals.application.port.in.HabitsUseCase;
import app.topend.api.goals.application.port.in.StandingsUseCase;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.HabitDraft;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/**
 * Habits, their ticks and the sessions added by hand (R44, R136, R138, R140, R141, R143). The author
 * of every record is the signed-in owner, never a field of the body (R7).
 */
@RestController
public class HabitsController {

	private final HabitsUseCase habits;

	private final StandingsUseCase standings;

	public HabitsController(HabitsUseCase habits, StandingsUseCase standings) {
		this.habits = habits;
		this.standings = standings;
	}

	@GetMapping("/habits/{id}")
	public Mono<StandingAnswers.HabitEvidenceAnswer> habit(@PathVariable String id) {
		return this.standings.habit(id).map(StandingAnswers.HabitEvidenceAnswer::of);
	}

	/** The active habits with this week's count. */
	@GetMapping("/habits/today")
	public Mono<StandingAnswers.TodayAnswer> today() {
		return this.standings.today().map(StandingAnswers.TodayAnswer::of);
	}

	@PostMapping(value = "/habits", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> create(@RequestBody NewHabit habit, Authentication owner) {
		return Answers.version(this.habits.create(habit.id(), habit.versionId(), habit.version(), owner.getName()));
	}

	@PostMapping(value = "/habits/{id}/versions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> change(@PathVariable String id, @RequestBody Change change,
			Authentication owner) {
		return Answers.version(this.habits.change(id, change.versionId(), change.version(), owner.getName()));
	}

	@PostMapping(value = "/habits/{id}/end", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedVersion>> end(@PathVariable String id, @RequestBody Answers.End end,
			Authentication owner) {
		return Answers.version(this.habits.end(id, end.versionId(), end.reason(), owner.getName()));
	}

	@DeleteMapping("/habits/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> remove(@PathVariable String id, @RequestParam String versionId, Authentication owner) {
		return this.habits.remove(id, versionId, owner.getName());
	}

	@PutMapping(value = "/habits/order", consumes = MediaType.APPLICATION_JSON_VALUE)
	@ResponseStatus(HttpStatus.NO_CONTENT)
	public Mono<Void> order(@RequestBody Answers.Order order, Authentication owner) {
		return this.habits.order(order.ids(), owner.getName());
	}

	@PostMapping(value = "/habits/{id}/ticks", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedEntry>> tick(@PathVariable String id, @RequestBody EntryDraft tick,
			Authentication owner) {
		return Answers.entry(tick.id(), this.habits.tick(id, tick, owner.getName()));
	}

	@PostMapping(value = "/habits/{id}/sessions", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<ResponseEntity<Answers.SavedEntry>> session(@PathVariable String id, @RequestBody EntryDraft session,
			Authentication owner) {
		return Answers.entry(session.id(), this.habits.session(id, session, owner.getName()));
	}

	record NewHabit(String id, String versionId, HabitDraft version) {
	}

	record Change(String versionId, HabitDraft version) {
	}

}
