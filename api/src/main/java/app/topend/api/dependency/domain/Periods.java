package app.topend.api.dependency.domain;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.LinkedList;
import java.util.List;

import app.topend.api.dependency.domain.TrackVersion.Per;

/**
 * What a reduction comes to (R147), in days or in weeks from Monday, in the owner's zone.
 *
 * @param now the running period
 * @param past the full periods before it, at most eight, oldest first
 * @param late the average of the last four full periods, or null while there are fewer
 * @param early the average of the four before those, or null while there are fewer than eight
 */
public record Periods(Period now, List<Period> past, Double late, Double early) {

	private static final int COMPARED = 4;

	/** @param max the maximum it counts against: the last one made before it was over */
	public record Period(LocalDate from, LocalDate to, double sum, double max) {
	}

	/** @param uses those that stand */
	public static Periods of(Track track, List<Use> uses, Instant now, ZoneId zone) {
		List<TrackVersion> versions = sinceTheLengthChanged(track.versions());
		Per per = track.latest().per();
		LocalDate running = start(per, LocalDate.ofInstant(track.countedTo(now), zone));
		LinkedList<Period> past = new LinkedList<>();
		for (LocalDate from = back(per, running); past.size() < 2 * COMPARED
				&& isCounted(from, per, track, versions, zone); from = back(per, from)) {
			past.addFirst(period(from, per, versions, uses, zone));
		}
		int full = past.size();
		return new Periods(period(running, per, versions, uses, zone), List.copyOf(past),
				full < COMPARED ? null : average(past.subList(full - COMPARED, full)),
				full < 2 * COMPARED ? null : average(past.subList(0, COMPARED)));
	}

	/** Periods of a new length count from the one the length was changed in. */
	private static List<TrackVersion> sinceTheLengthChanged(List<TrackVersion> versions) {
		int first = versions.size() - 1;
		while (first > 0 && versions.get(first - 1).per() == versions.get(first).per()) {
			first--;
		}
		return versions.subList(first, versions.size());
	}

	/** A period the track began in is not a full one. */
	private static boolean isCounted(LocalDate from, Per per, Track track, List<TrackVersion> versions, ZoneId zone) {
		boolean lengthChanged = versions.size() < track.versions().size();
		return !from.atStartOfDay(zone).toInstant().isBefore(track.from())
				&& !(lengthChanged && from.isBefore(start(per, savedOn(versions.getFirst(), zone))));
	}

	private static Period period(LocalDate from, Per per, List<TrackVersion> versions, List<Use> uses, ZoneId zone) {
		LocalDate to = per == Per.week ? from.plusDays(6) : from;
		BigDecimal sum = uses.stream()
			.filter(use -> !use.day(zone).isBefore(from) && !use.day(zone).isAfter(to))
			.map(use -> BigDecimal.valueOf(use.counted()))
			.reduce(BigDecimal.ZERO, BigDecimal::add);
		TrackVersion counting = versions.stream()
			.filter(version -> !savedOn(version, zone).isAfter(to))
			.reduce((earlier, later) -> later)
			.orElse(versions.getFirst());
		return new Period(from, to, sum.doubleValue(), counting.max());
	}

	private static LocalDate savedOn(TrackVersion version, ZoneId zone) {
		return LocalDate.ofInstant(version.savedAt(), zone);
	}

	private static LocalDate start(Per per, LocalDate day) {
		return per == Per.week ? day.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : day;
	}

	private static LocalDate back(Per per, LocalDate from) {
		return per == Per.week ? from.minusWeeks(1) : from.minusDays(1);
	}

	private static double average(List<Period> periods) {
		return periods.stream()
			.map(period -> BigDecimal.valueOf(period.sum()))
			.reduce(BigDecimal.ZERO, BigDecimal::add)
			.divide(BigDecimal.valueOf(periods.size()))
			.doubleValue();
	}

}
