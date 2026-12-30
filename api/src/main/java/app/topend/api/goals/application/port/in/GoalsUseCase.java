package app.topend.api.goals.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.SavedGoal;
import reactor.core.publisher.Mono;

/**
 * Goals, saved, changed, ended, removed and put in order, and the numbers typed for them (R41, R131,
 * R135 to R137). The ids come from the device, so a call repeated with the same one saves nothing new.
 */
public interface GoalsUseCase {

	Mono<Goals> goals();

	Mono<Saved> create(String goalId, String versionId, GoalDraft draft, String author);

	Mono<Saved> change(String goalId, String versionId, GoalDraft draft, String author);

	/** @param reason finished or stopped */
	Mono<Saved> end(String goalId, String versionId, String reason, String author);

	/** Completes also when the goal is unknown or was removed before. */
	Mono<Void> remove(String goalId, String versionId, String author);

	Mono<Void> order(List<String> ids, String author);

	/** Answers whether the entry was there already. */
	Mono<Boolean> number(String goalId, EntryDraft draft, String author);

	/** Every goal that was not removed, the active ones in the owner's order, as of the owner's {@code today}. */
	record Goals(LocalDate today, String zone, List<SavedGoal> active, List<SavedGoal> ended) {
	}

}
