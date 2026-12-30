package app.topend.api.goals.adapter.out.wearable;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoField;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import app.topend.api.goals.application.port.out.KindsSeen;
import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Measured;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Recorded;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Source;
import app.topend.api.goals.domain.StopReason;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.WatchDay;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Nights by the day they ended on, and training by the day it began on (R131). */
@Component
public class WatchValues implements ValueSource, KindsSeen {

	private final WatchDaysUseCase days;

	private final SyncUseCase sync;

	public WatchValues(WatchDaysUseCase days, SyncUseCase sync) {
		this.days = days;
		this.sync = sync;
	}

	@Override
	public Source source() {
		return Source.watch;
	}

	@Override
	public Mono<List<String>> kinds() {
		return this.days.kinds();
	}

	@Override
	public Mono<Found> read(Wanted wanted) {
		return Mono
			.zip(this.days.days(wanted.from(), wanted.today()),
					this.sync.whyStopped().map(WatchValues::reason).map(Optional::of).defaultIfEmpty(Optional.empty()))
			.map(read -> {
				Map<Measured, Series> series = wanted.measured()
					.stream()
					.collect(Collectors.toMap(Function.identity(),
							measured -> measured.trains() ? training(measured, read.getT1())
									: night(measured.measure(), read.getT1(), wanted.zone())));
				Map<Measured, StopReason> stops = read.getT2()
					.map(reason -> wanted.measured()
						.stream()
						.collect(Collectors.toMap(Function.identity(), measured -> reason)))
					.orElse(Map.of());
				List<Recorded> recorded = read.getT1()
					.stream()
					.flatMap(day -> day.activities().stream())
					.map(activity -> new Recorded(activity.id(), activity.kind(), activity.day(),
							activity.seconds() == null ? null : Math.toIntExact(Math.round(activity.seconds() / 60.0))))
					.toList();
				return new Found(new Readings(series, stops, recorded, Map.of()), false);
			});
	}

	/** The watch's module tells an erase of its records by itself. */
	private static StopReason reason(SyncUseCase.WhyStopped why) {
		return switch (why) {
			case notConnected -> StopReason.notConnected;
			case keyRefused -> StopReason.keyRefused;
			case stopped -> StopReason.syncStopped;
			case erased -> StopReason.erased;
		};
	}

	/** A complete day without training is worth 0; a day that is not complete can still get more. */
	private static Series training(Measured measured, List<WatchDaysUseCase.Entry> days) {
		NavigableMap<LocalDate, Double> values = new TreeMap<>();
		Set<LocalDate> unfinished = new HashSet<>();
		for (WatchDaysUseCase.Entry day : days) {
			List<Activity> counted = day.activities()
				.stream()
				.filter(activity -> measured.isOfKind(activity.kind()))
				.toList();
			if (day.day().complete() || !counted.isEmpty()) {
				values.put(day.day().date(),
						counted.stream().mapToDouble(activity -> amount(measured.measure(), activity)).sum());
			}
			if (!day.day().complete()) {
				unfinished.add(day.day().date());
			}
		}
		return new Series(values, unfinished);
	}

	/** What the watch did not measure adds nothing. */
	private static double amount(Measure measure, Activity activity) {
		return switch (measure) {
			case trainingSessions -> 1;
			case trainingMinutes -> orNothing(activity.seconds()) / 60;
			case trainingKm -> orNothing(activity.meters()) / 1000;
			case trainingKcal -> orNothing(activity.activeKcal());
			case trainingLoad -> orNothing(activity.load());
			default -> throw new IllegalArgumentException(measure + " is no training");
		};
	}

	private static double orNothing(Number amount) {
		return amount == null ? 0 : amount.doubleValue();
	}

	private static Series night(Measure measure, List<WatchDaysUseCase.Entry> days, ZoneId zone) {
		Map<LocalDate, Double> values = new HashMap<>();
		for (WatchDaysUseCase.Entry day : days) {
			Double value = value(measure, day.day().day(), zone);
			if (value != null) {
				values.put(day.day().date(), value);
			}
		}
		return Series.of(values);
	}

	private static Double value(Measure measure, WatchDay day, ZoneId zone) {
		Night night = day.night();
		return switch (measure) {
			case sleep -> night == null ? null : asleep(night);
			case bedtime -> night == null ? null : (Double) Measure.bedtimeOf(night.start().atZone(zone).toLocalTime());
			case wakeTime -> night == null ? null
					: (Double) (double) night.end().atZone(zone).get(ChronoField.MINUTE_OF_DAY);
			case sleepScore -> night == null ? null : orNull(night.score());
			case naps -> orNull(day.napMin());
			case heartRateVariability -> day.hrv() == null ? null : orNull(day.hrv().lastNight());
			case restingHeartRate -> orNull(day.restingHeartRate());
			case bodyBattery -> day.bodyBattery() == null ? null : orNull(day.bodyBattery().onWaking());
			default -> throw new IllegalArgumentException(measure + " does not come from a night");
		};
	}

	/** The parts of a night the watch gave; null when it gave none. */
	private static Double asleep(Night night) {
		List<Integer> parts = Stream.of(night.deepMin(), night.lightMin(), night.remMin())
			.filter(Objects::nonNull)
			.toList();
		return parts.isEmpty() ? null : (Double) parts.stream().mapToDouble(Integer::doubleValue).sum();
	}

	private static Double orNull(Integer value) {
		return value == null ? null : (Double) value.doubleValue();
	}

}
