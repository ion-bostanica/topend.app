package app.topend.api.care.application.port.in;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.care.domain.CareDay;
import app.topend.api.care.domain.MarkDraft;
import app.topend.api.care.domain.UseDraft;
import reactor.core.publisher.Mono;

/**
 * The days as they were planned and marked, their marks and the logged uses (R33, R34, R93, R94). The
 * ids come from the device, so a call repeated with the same id saves nothing new.
 */
public interface DaysUseCase {

	int MAX_DAYS = 31;

	/** At most {@link #MAX_DAYS} days, none ahead of the owner's today; else {@link BadRange}. */
	Mono<Days> days(LocalDate from, LocalDate to);

	/** Answers whether the mark was saved before. */
	Mono<Boolean> mark(MarkDraft draft, String author);

	/** Logs, changes or removes a use; answers whether the record was saved before. */
	Mono<Boolean> use(UseDraft draft, String author);

	/**
	 * @param firstDay the first day of the plan that starts first; null without a plan
	 * @param next what is due first after today; null when nothing is
	 */
	record Days(LocalDate today, String zone, LocalDate firstDay, Next next, List<CareDay> days) {
	}

	record Next(String name, LocalDate date) {
	}

	class BadRange extends RuntimeException {

		public BadRange() {
			super("from..to must be 1 to " + MAX_DAYS + " days, none ahead");
		}

	}

}
