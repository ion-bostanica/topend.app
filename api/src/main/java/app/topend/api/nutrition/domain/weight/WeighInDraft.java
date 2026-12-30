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
 */
public record WeighInDraft(String id, String after, LocalDate date, Double kg, LocalDate movedFrom, Long ageMs) {

	static final double MIN_KG = 30;

	static final double MAX_KG = 300;

	static final int FIRST_YEAR = 1900;

	public WeighInDraft {
		movedFrom = Objects.equals(movedFrom, date) ? null : movedFrom;
	}

	/** Whether {@code saved}, found under this id, is this weigh-in, sent before. */
	public boolean repeats(WeighIn saved) {
		return !saved.removed() && saved.date().equals(this.date) && saved.kg().equals(this.kg)
				&& Objects.equals(saved.movedFrom(), this.movedFrom);
	}

	/**
	 * The record to save. One kept on a device through an erase, or about a weigh-in that was removed or
	 * moved since, is refused with {@link Refused#GONE} (R152).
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
		if (madeAt.isBefore(saved.firstProfileSavedAt()) || saved.isFreed(this.date, this.after)
				|| (this.movedFrom != null && !saved.stands(this.movedFrom))) {
			throw new Refused(Refused.GONE);
		}
		return new WeighIn(this.id, this.after, this.date, this.kg, this.movedFrom, false, madeAt, author,
				saved.nextSavedAt(now));
	}

}
