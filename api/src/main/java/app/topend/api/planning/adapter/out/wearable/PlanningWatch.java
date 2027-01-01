package app.topend.api.planning.adapter.out.wearable;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

import app.topend.api.planning.application.port.out.WatchSource;
import app.topend.api.planning.domain.Slept;
import app.topend.api.planning.domain.Trained;
import app.topend.api.planning.domain.WatchedDay;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.WatchDay;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Nights by the day they ended on, and activities by the day they began on. */
@Component
public class PlanningWatch implements WatchSource {

	private static final Hrv NO_HRV = new Hrv(null, null, null, null);

	private static final BodyBattery NO_BATTERY = new BodyBattery(null, null);

	private final WatchDaysUseCase days;

	public PlanningWatch(WatchDaysUseCase days) {
		this.days = days;
	}

	@Override
	public Mono<List<WatchedDay>> days(LocalDate from, LocalDate to, ZoneId zone) {
		return this.days.days(from, to)
			.map(entries -> entries.stream()
				.map(entry -> new WatchedDay(entry.day().date(), entry.day().complete(),
						slept(entry.day().day(), zone),
						entry.activities().stream().map(PlanningWatch::trained).toList()))
				.toList());
	}

	private static Slept slept(WatchDay day, ZoneId zone) {
		Night night = day.night();
		if (night == null) {
			return null;
		}
		Hrv hrv = day.hrv() == null ? NO_HRV : day.hrv();
		BodyBattery battery = day.bodyBattery() == null ? NO_BATTERY : day.bodyBattery();
		return new Slept(day.date(), night.start().atZone(zone).toLocalTime(), night.end().atZone(zone).toLocalTime(),
				night.deepMin(), night.lightMin(), night.remMin(), night.awakeMin(), night.score(), day.napMin(),
				hrv.lastNight(), hrv.balancedLow(), hrv.balancedHigh(), battery.atBedtime(), battery.onWaking(),
				day.restingHeartRate());
	}

	private static Trained trained(Activity activity) {
		return new Trained(activity.localStart(), activity.kind(), activity.seconds(), activity.meters(),
				activity.activeKcal(), activity.averageHeartRate(), activity.highestHeartRate(), activity.load(),
				activity.aerobicEffect(), activity.anaerobicEffect());
	}

}
