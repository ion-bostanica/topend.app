package app.topend.api.dependency.domain;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;

import app.topend.api.device.DeviceRecord;
import app.topend.api.device.Refused;
import app.topend.api.device.SavedTimes;

/**
 * A use as the device sends it, unchecked; also a change of one or, with {@code removed}, its removal.
 * A change keeps the moment and the amount it does not name.
 *
 * @param about the id of the use that is changed or removed
 * @param ageMs how long ago it was logged, changed or removed
 */
public record UseDraft(String id, String after, String about, Long ageMs, Instant at, Double amount,
		Boolean removed) {

	/** Whether {@code saved}, found under this id, is this record, sent before for the same track. */
	public boolean repeats(Use saved, String trackId) {
		if (!saved.trackId().equals(trackId) || saved.removed() != removal()) {
			return false;
		}
		return removal() || (this.at == null || moment().equals(saved.at()))
				&& (this.amount == null || saved.amount() == null || this.amount.equals(saved.amount()));
	}

	/** @param saved every record of a use of the track */
	public Use use(Track track, List<Use> saved, Instant now, String author) {
		if (this.ageMs != null && this.ageMs < 0) {
			throw new Refused("ahead");
		}
		Use before = changed(saved);
		return new Use(this.id, this.after, entryId(saved), track.id(),
				removal() ? before.at() : checkedMoment(before, track, now),
				removal() ? null : checkedAmount(before, track), removal(), DeviceRecord.made(now, this.ageMs), author,
				SavedTimes.after(now, saved.stream().map(Use::savedAt)));
	}

	private boolean removal() {
		return Boolean.TRUE.equals(this.removed);
	}

	/** MongoDB keeps milliseconds. */
	private Instant moment() {
		return this.at.truncatedTo(ChronoUnit.MILLIS);
	}

	/** An ended track takes the uses up to its end. */
	private Instant checkedMoment(Use before, Track track, Instant now) {
		if (this.at == null && before == null) {
			throw new Refused("at");
		}
		Instant moment = this.at == null ? before.at() : moment();
		if (moment.isAfter(now)) {
			throw new Refused("ahead");
		}
		if (moment.isBefore(track.from())) {
			throw new Refused("before");
		}
		if (moment.isAfter(track.countedTo(now))) {
			throw new Refused("ended");
		}
		return moment;
	}

	/** Without a unit an amount is left out, not refused. */
	private Double checkedAmount(Use before, Track track) {
		if (before != null && (this.amount == null || !track.takesAmount())) {
			return before.amount();
		}
		if (!track.takesAmount()) {
			return null;
		}
		if (this.amount == null || !(this.amount > 0) || !Double.isFinite(this.amount)) {
			throw new Refused("amount");
		}
		return this.amount;
	}

	/** The use this changes or removes, null for a new one; one removed before can be removed again. */
	private Use changed(List<Use> saved) {
		if (this.about == null) {
			if (removal()) {
				throw new Refused("about");
			}
			return null;
		}
		Use named = named(saved, this.about).orElseThrow(() -> new Refused(Refused.GONE));
		return Use.standing(saved)
			.stream()
			.filter(use -> use.entryId().equals(named.entryId()))
			.findFirst()
			.or(() -> removal() ? Optional.of(named) : Optional.empty())
			.orElseThrow(() -> new Refused(Refused.GONE));
	}

	/** One that names only its device's previous record belongs to the use of that record. */
	private String entryId(List<Use> saved) {
		return named(saved, this.about == null ? this.after : this.about).map(Use::entryId).orElse(this.id);
	}

	private static Optional<Use> named(List<Use> saved, String id) {
		return saved.stream().filter(use -> use.id().equals(id)).findFirst();
	}

}
