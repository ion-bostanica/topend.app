package app.topend.api.nutrition.domain.weight;

import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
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

	/**
	 * Whether the record {@code id}, or one it came after, took its weight off {@code date} already. When
	 * one of them never arrived the rest can't be followed; then it did if a move from {@code date} to
	 * {@code to} arrived and the date is still free because of it, or has another weight than {@code moved}.
	 *
	 * @param moved the weigh-in that stood on {@code date} when the device moved it; null when not told
	 */
	boolean hasFreed(String id, LocalDate date, LocalDate to, String moved) {
		if (date == null) {
			return false;
		}
		Set<String> seen = new HashSet<>();
		String next = id;
		Optional<WeighIn> record = find(next);
		while (record.isPresent() && seen.add(next)) {
			if (date.equals(record.get().movedFrom())) {
				return true;
			}
			next = record.get().after();
			record = find(next);
		}
		boolean lost = next != null && !knows(next);
		if (!lost) {
			return false;
		}
		if (stands(date)) {
			return !this.standing.get(date).id().equals(moved)
					&& this.records.stream().anyMatch(weighIn -> moves(weighIn, date, to));
		}
		return wasMoved(date, to);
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
		boolean named = this.records.stream().anyMatch(weighIn -> weighIn.id().equals(after) && weighIn.weighs(date))
				|| this.profiles.stream()
					.anyMatch(typed -> typed.id().equals(after) && typed.weightDate().equals(date));
		return named && !stands(date);
	}

}
