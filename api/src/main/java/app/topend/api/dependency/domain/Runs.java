package app.topend.api.dependency.domain;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * What an abstinence comes to (R145, R146). A day of a run is 24 hours, whatever the clocks did; a day
 * without a use is a date in the owner's zone.
 *
 * @param since the last use, or the start while there is none
 * @param first whether there is no use yet
 * @param earlier the runs that a use ended, newest first
 * @param longest the days of the longest run, the running one included
 * @param next the milestone ahead, in days, or null when all are passed
 * @param passed the milestones the running time has reached
 * @param span the last 90 days, or as many as the track has
 * @param clear how many of them have no use
 */
public record Runs(Instant since, boolean first, List<Run> earlier, long longest, Integer next,
		List<Integer> passed, long span, long clear) {

	static final List<Integer> MILESTONES = List.of(1, 7, 30, 90, 365);

	private static final int SPAN = 90;

	public record Run(Instant from, Instant to, long days) {

		private static Run between(Instant from, Instant to) {
			return new Run(from, to, Duration.between(from, to).toDays());
		}

	}

	/** @param uses those that stand, newest first */
	public static Runs of(Track track, List<Use> uses, Instant now, ZoneId zone) {
		Instant until = track.countedTo(now);
		List<Run> earlier = new ArrayList<>();
		Instant to = null;
		for (Instant start : Stream.concat(uses.stream().map(Use::at), Stream.of(track.from())).toList()) {
			if (to != null) {
				earlier.add(Run.between(start, to));
			}
			to = start;
		}
		Instant since = uses.isEmpty() ? track.from() : uses.getFirst().at();
		long days = Run.between(since, until).days();
		List<Integer> milestones = Stream.concat(MILESTONES.stream(), track.latest().own().stream()).sorted().toList();
		LocalDate today = LocalDate.ofInstant(until, zone);
		long span = Math.min(SPAN, ChronoUnit.DAYS.between(LocalDate.ofInstant(track.from(), zone), today) + 1);
		long used = uses.stream()
			.map(use -> use.day(zone))
			.filter(day -> ChronoUnit.DAYS.between(day, today) < span)
			.distinct()
			.count();
		return new Runs(since, uses.isEmpty(), List.copyOf(earlier),
				Math.max(days, earlier.stream().mapToLong(Run::days).max().orElse(0)),
				milestones.stream().filter(milestone -> milestone > days).findFirst().orElse(null),
				milestones.stream().filter(milestone -> milestone <= days).toList(), span, span - used);
	}

}
