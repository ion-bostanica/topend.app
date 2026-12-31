package app.topend.api.nutrition.domain.weight;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.NavigableSet;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Stream;

import app.topend.api.device.DeviceRecord;
import app.topend.api.device.SavedTimes;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;

/**
 * The one weight that stands on each date (R129). A weight typed with the profile is a weigh-in of its
 * date made when the profile was saved, so a weigh-in made later, or its removal, takes its place.
 */
public final class WeighIns {

	/** @param id of the weigh-in, or of the profile version the weight was typed with */
	public record Weighed(String id, LocalDate date, double kg) {
	}

	/** Days in a row, both included; {@code from} is null when every earlier day belongs to it. */
	public record Range(LocalDate from, LocalDate to) {
	}

	private final List<WeighIn> records;

	private final List<Profile> profiles;

	private final NavigableMap<LocalDate, Weighed> standing = new TreeMap<>();

	/** The weight of the days before the first date that has one; null when none stands. */
	private final DayTarget.BodyWeight beforeFirst;

	/**
	 * @param records every record of every weigh-in
	 * @param profiles every profile version, at least one
	 */
	public WeighIns(List<WeighIn> records, List<Profile> profiles) {
		this.records = List.copyOf(records);
		this.profiles = profiles.stream().sorted(Comparator.comparing(Profile::savedAt)).toList();
		Map<LocalDate, List<WeighIn>> byDate = new HashMap<>();
		for (WeighIn weighIn : this.records) {
			Stream.of(weighIn.date(), weighIn.movedFrom())
				.filter(Objects::nonNull)
				.forEach(date -> byDate.computeIfAbsent(date, none -> new ArrayList<>()).add(weighIn));
		}
		Map<LocalDate, Double> firstTyped = new HashMap<>();
		for (Profile typed : this.profiles) {
			if (!byDate.containsKey(typed.weightDate())) {
				firstTyped.putIfAbsent(typed.weightDate(), typed.weightKg());
			}
		}
		for (Profile typed : this.profiles) {
			byDate.computeIfAbsent(typed.weightDate(), none -> new ArrayList<>()).add(typed(typed));
		}
		byDate.forEach((date, ofDate) -> DeviceRecord.counting(ofDate)
			.filter(weighIn -> weighIn.weighs(date))
			.ifPresent(weighIn -> this.standing.put(date, new Weighed(weighIn.id(), date, weighIn.kg()))));
		this.beforeFirst = this.standing.isEmpty() ? null
				: new DayTarget.BodyWeight(
						firstTyped.getOrDefault(this.standing.firstKey(), this.standing.firstEntry().getValue().kg()),
						this.standing.firstKey());
	}

	private static WeighIn typed(Profile profile) {
		return new WeighIn(profile.id(), null, profile.weightDate(), profile.weightKg(), null, false, profile.savedAt(),
				profile.author(), profile.savedAt());
	}

	public List<Weighed> newestFirst() {
		return List.copyOf(this.standing.descendingMap().values());
	}

	public boolean isEmpty() {
		return this.standing.isEmpty();
	}

	public boolean stands(LocalDate date) {
		return this.standing.containsKey(date);
	}

	private boolean stands(LocalDate date, String id) {
		return stands(date) && this.standing.get(date).id().equals(id);
	}

	/** The latest weight on or before the date, else the earliest one (R80). */
	public Optional<DayTarget.BodyWeight> on(LocalDate date) {
		return Optional.ofNullable(this.standing.floorEntry(date))
			.map(entry -> new DayTarget.BodyWeight(entry.getValue().kg(), entry.getKey()))
			.or(() -> Optional.ofNullable(this.beforeFirst));
	}

	public Optional<WeighIn> find(String id) {
		return this.records.stream().filter(weighIn -> weighIn.id().equals(id)).findFirst();
	}

	public WeighIns with(WeighIn next) {
		return new WeighIns(Stream.concat(this.records.stream(), Stream.of(next)).toList(), this.profiles);
	}

	/** As it was right before {@code weighIn} was saved. */
	public WeighIns before(WeighIn weighIn) {
		return new WeighIns(
				this.records.stream().filter(earlier -> earlier.savedAt().isBefore(weighIn.savedAt())).toList(),
				this.profiles.stream().filter(typed -> !typed.savedAt().isAfter(weighIn.savedAt())).toList());
	}

	/** The record that takes the weight off {@code date}. */
	public WeighIn removal(String id, LocalDate date, Instant now, String author) {
		return new WeighIn(id, this.standing.get(date).id(), date, null, null, true, now, author, nextSavedAt(now));
	}

	/**
	 * The past days whose weight, and so whose food target, is not the one of {@code before} any more,
	 * oldest first (R130).
	 */
	public List<Range> changedSince(WeighIns before, LocalDate today) {
		NavigableSet<LocalDate> starts = new TreeSet<>(this.standing.headMap(today).keySet());
		starts.addAll(before.standing.headMap(today).keySet());
		List<Range> changed = new ArrayList<>();
		LocalDate from = null;
		boolean open = !sameWeight(before, starts.isEmpty() ? today.minusDays(1) : starts.first().minusDays(1));
		for (LocalDate start : starts) {
			boolean differs = !sameWeight(before, start);
			if (open && !differs) {
				changed.add(new Range(from, start.minusDays(1)));
			}
			else if (!open && differs) {
				from = start;
			}
			open = differs;
		}
		if (open) {
			changed.add(new Range(from, today.minusDays(1)));
		}
		return List.copyOf(changed);
	}

	private boolean sameWeight(WeighIns other, LocalDate date) {
		return on(date).map(DayTarget.BodyWeight::kg).equals(other.on(date).map(DayTarget.BodyWeight::kg));
	}

	Instant firstProfileSavedAt() {
		return this.profiles.getFirst().savedAt();
	}

	Instant nextSavedAt(Instant now) {
		return SavedTimes.after(now, this.records.stream().map(WeighIn::savedAt));
	}

	/** Whether a weigh-in, a removal or a weight typed with the profile has this id. */
	boolean knows(String id) {
		return find(id).isPresent() || this.profiles.stream().anyMatch(typed -> typed.id().equals(id));
	}

	/** What a change that names an old date does with it. */
	enum OldDate {

		/** The weight that was moved, or one that replaced it there, still stands: the change takes it off. */
		TO_FREE,

		/** Nothing to do: the move arrived before, so a weight there now was logged since. */
		AS_IT_IS,

		/** The weight that was moved has been removed, moved elsewhere or erased since. */
		GONE

	}

	/**
	 * What a change of {@code after} that moved a weight from {@code date} to {@code to} does with
	 * {@code date}. {@code moved} decides when the device told it, and the chain of records when not.
	 *
	 * @param unanswered whether {@code after} got no answer, so an earlier send of the move may have arrived
	 * @param moved the weigh-in that stood on {@code date} when the device moved it; null when not told
	 */
	OldDate oldDate(String after, boolean unanswered, LocalDate date, LocalDate to, String moved) {
		if (date == null) {
			return OldDate.AS_IT_IS;
		}
		if (moved != null && !knows(moved)) {
			return OldDate.GONE;
		}
		boolean lostItsWeight = !knows(after) && !stands(to);
		if (moved == null || !weighed(moved, date)) {
			if (hasFreed(after, date, to)) {
				return lostItsWeight ? OldDate.GONE : OldDate.AS_IT_IS;
			}
			return stands(date) ? OldDate.TO_FREE : OldDate.GONE;
		}
		if (stands(date, moved)) {
			return OldDate.TO_FREE;
		}
		List<WeighIn> since = this.records.stream().filter(weighIn -> before(weighIn).weighed(moved, date)).toList();
		List<WeighIn> chain = chain(after);
		boolean arrived = since.stream()
			.anyMatch(weighIn -> date.equals(weighIn.movedFrom())
					&& (chain.contains(weighIn) || (unanswered && weighIn.weighs(to))));
		if (arrived) {
			return lostItsWeight ? OldDate.GONE : OldDate.AS_IT_IS;
		}
		boolean replaced = stands(date) && since.stream().noneMatch(weighIn -> empties(weighIn, date));
		return replaced ? OldDate.TO_FREE : OldDate.GONE;
	}

	/** The record {@code id} and those it came after, newest first, up to one that is not held. */
	private List<WeighIn> chain(String id) {
		Set<WeighIn> chain = new LinkedHashSet<>();
		Optional<WeighIn> record = find(id);
		while (record.isPresent() && chain.add(record.get())) {
			record = find(record.get().after());
		}
		return List.copyOf(chain);
	}

	/** Whether {@code weighIn}, a move or a removal, left {@code date} without a weight when it was saved. */
	private boolean empties(WeighIn weighIn, LocalDate date) {
		WeighIns before = before(weighIn);
		return before.stands(date) && !before.with(weighIn).stands(date);
	}

	/**
	 * Whether the record {@code id}, or one it came after, took its weight off {@code date} already and none
	 * after that put one there again. When one of them never arrived the rest can't be followed; then it did
	 * if a move from {@code date} to {@code to} arrived and the date is still free because of it, or has
	 * another weight.
	 */
	private boolean hasFreed(String id, LocalDate date, LocalDate to) {
		List<WeighIn> chain = chain(id);
		for (WeighIn weighIn : chain) {
			if (weighIn.weighs(date)) {
				return false;
			}
			if (date.equals(weighIn.movedFrom())) {
				return true;
			}
		}
		String first = chain.isEmpty() ? id : chain.getLast().after();
		if (first == null || knows(first)) {
			return false;
		}
		return stands(date) ? this.records.stream().anyMatch(weighIn -> moves(weighIn, date, to)) : wasMoved(date, to);
	}

	/** Whether the record that counts on {@code date} moved its weight to {@code to}. */
	private boolean wasMoved(LocalDate date, LocalDate to) {
		return DeviceRecord
			.counting(this.records.stream()
				.filter(weighIn -> date.equals(weighIn.date()) || date.equals(weighIn.movedFrom()))
				.toList())
			.filter(weighIn -> moves(weighIn, date, to))
			.isPresent();
	}

	private static boolean moves(WeighIn weighIn, LocalDate date, LocalDate to) {
		return date.equals(weighIn.movedFrom()) && weighIn.weighs(to);
	}

	/** Whether {@code after} names a weight of the date that was removed or moved away since. */
	boolean isFreed(LocalDate date, String after) {
		return weighed(after, date) && !stands(date);
	}

	/** Whether {@code id} is a weight that was saved for {@code date}, whether or not it stands. */
	private boolean weighed(String id, LocalDate date) {
		return this.records.stream().anyMatch(weighIn -> weighIn.id().equals(id) && weighIn.weighs(date))
				|| this.profiles.stream().anyMatch(typed -> typed.id().equals(id) && typed.weightDate().equals(date));
	}

}
