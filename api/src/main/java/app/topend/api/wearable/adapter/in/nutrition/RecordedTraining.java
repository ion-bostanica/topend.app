package app.topend.api.wearable.adapter.in.nutrition;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import java.util.stream.Collectors;

import app.topend.api.nutrition.application.port.out.ActivityEnergyPort;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Hands nutrition the energy recorded on each day; which figure counts is decided there (ADR 0022). */
@Component
public class RecordedTraining implements ActivityEnergyPort {

	private final WatchDayStore days;

	private final ActivityStore activities;

	public RecordedTraining(WatchDayStore days, ActivityStore activities) {
		this.days = days;
		this.activities = activities;
	}

	@Override
	public Mono<Map<LocalDate, DayTarget.Recorded>> recordedBetween(LocalDate from, LocalDate to) {
		return Mono.zip(this.days.between(from, to).collectMap(SavedDay::date, SavedDay::complete),
				this.activities.between(from, to)
					.map(SavedActivity::activity)
					.filter(activity -> activity.activeKcal() != null)
					.collect(Collectors.groupingBy(Activity::day, Collectors.summingInt(Activity::activeKcal))),
				RecordedTraining::byDay);
	}

	private static Map<LocalDate, DayTarget.Recorded> byDay(Map<LocalDate, Boolean> complete,
			Map<LocalDate, Integer> kcal) {
		Map<LocalDate, DayTarget.Recorded> recorded = new HashMap<>();
		complete.forEach((date, over) -> recorded.put(date, new DayTarget.Recorded(kcal.getOrDefault(date, 0), over)));
		kcal.forEach((date, sum) -> recorded.putIfAbsent(date, new DayTarget.Recorded(sum, false)));
		return recorded;
	}

}
