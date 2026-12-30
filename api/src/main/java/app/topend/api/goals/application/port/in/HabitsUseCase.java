package app.topend.api.goals.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.SavedHabit;
import reactor.core.publisher.Mono;

/**
 * Habits, saved, changed, ended, removed and put in order, with their ticks and the sessions added by
 * hand (R44, R136, R138, R140, R141, R143). The ids come from the device, so a call repeated with the
 * same one saves nothing new.
 */
public interface HabitsUseCase {

	Mono<Habits> habits();

	Mono<Saved> create(String habitId, String versionId, HabitDraft draft, String author);

	Mono<Saved> change(String habitId, String versionId, HabitDraft draft, String author);

	/** @param reason finished or stopped */
	Mono<Saved> end(String habitId, String versionId, String reason, String author);

	/** Completes also when the habit is unknown or was removed before. */
	Mono<Void> remove(String habitId, String versionId, String author);

	Mono<Void> order(List<String> ids, String author);

	/** Answers whether the entry was there already. */
	Mono<Boolean> tick(String habitId, EntryDraft draft, String author);

	/** Answers whether the entry was there already. */
	Mono<Boolean> session(String habitId, EntryDraft draft, String author);

	/** Every habit that was not removed, the active ones in the owner's order, as of the owner's {@code today}. */
	record Habits(LocalDate today, String zone, List<SavedHabit> active, List<SavedHabit> ended) {
	}

}
