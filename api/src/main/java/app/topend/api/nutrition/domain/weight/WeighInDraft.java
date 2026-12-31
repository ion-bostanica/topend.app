package app.topend.api.nutrition.domain.weight;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Objects;

import app.topend.api.device.DeviceRecord;
import app.topend.api.device.Refused;

/**
 * A weigh-in as the device sends it, unchecked; also a change of one.
 *
 * @param movedFrom the date it had before, when the owner changed the date
 * @param ageMs how long ago it was made
 * @param unanswered whether {@code after} names a record of this device that never got an answer, so it
 * may not have arrived
 * @param moved the id of the weigh-in that stood on {@code movedFrom} when the owner moved it; null when
 * the app does not say
 */
public record WeighInDraft(String id, String after, LocalDate date, Double kg, LocalDate movedFrom, Long ageMs,
		Boolean unanswered, String moved) {

	static final double MIN_KG = 30;

	static final double MAX_KG = 300;

	static final int FIRST_YEAR = 1900;

	public WeighInDraft {
		movedFrom = Objects.equals(movedFrom, date) ? null : movedFrom;
	}

	/**
	 * Whether {@code there}, found under this id, is this weigh-in, sent before. What it freed is judged by
	 * what was saved before it, as on the first send.
	 */
	public boolean repeats(WeighIn there, WeighIns saved) {
		return !there.removed() && there.date().equals(this.date) && there.kg().equals(this.kg)
				&& (Objects.equals(there.movedFrom(), this.movedFrom)
						|| there.movedFrom() == null
								&& oldDate(saved.before(there)) == WeighIns.OldDate.AS_IT_IS);
	}

	private WeighIns.OldDate oldDate(WeighIns saved) {
		return saved.oldDate(this.after, Boolean.TRUE.equals(this.unanswered), this.movedFrom, this.date, this.moved);
	}

	/**
	 * The record to save. One kept on a device through an erase, one about a weigh-in that was erased,
	 * removed or moved since, and one made before its date was freed, is refused with
	 * {@link Refused#GONE} (R152).
	 */
	public WeighIn weighIn(WeighIns saved, LocalDate today, Instant now, String author) {
		if (this.date == null || this.date.getYear() < FIRST_YEAR) {
			throw new Refused("date");
		}
		if (this.kg == null || !(this.kg >= MIN_KG && this.kg <= MAX_KG)) {
			throw new Refused("kg");
		}
		if (this.date.isAfter(today) || (this.ageMs != null && this.ageMs < 0)) {
			throw new Refused("ahead");
		}
		Instant madeAt = DeviceRecord.made(now, this.ageMs);
		WeighIns.OldDate oldDate = oldDate(saved);
		LocalDate freed = oldDate == WeighIns.OldDate.TO_FREE ? this.movedFrom : null;
		boolean erased = this.after != null && !saved.knows(this.after) && !Boolean.TRUE.equals(this.unanswered);
		if (madeAt.isBefore(saved.firstProfileSavedAt()) || erased
				|| oldDate == WeighIns.OldDate.GONE || saved.isFreed(this.date, this.after)) {
			throw new Refused(Refused.GONE);
		}
		WeighIn next = new WeighIn(this.id, this.after, this.date, this.kg, freed, false, madeAt, author,
				saved.nextSavedAt(now));
		if (!saved.with(next).stands(this.date)) {
			throw new Refused(Refused.GONE);
		}
		return next;
	}

}
