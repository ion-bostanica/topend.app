package app.topend.api.wearable.application;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import app.topend.api.wearable.application.port.in.SyncUseCase.NotNow;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.application.port.out.ActivityStore;
import app.topend.api.wearable.application.port.out.OwnerZone;
import app.topend.api.wearable.application.port.out.WatchDayStore;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.SavedActivity;
import app.topend.api.wearable.domain.SavedDay;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

@Service
public class WatchDaysService implements WatchDaysUseCase {

	private final WatchDayStore days;

	private final ActivityStore activities;

	private final OwnerZone zones;

	public WatchDaysService(WatchDayStore days, ActivityStore activities, OwnerZone zones) {
		this.days = days;
		this.activities = activities;
		this.zones = zones;
	}

	/** Activities are saved before their day, so they are read after it: a new day never comes with old ones. */
	@Override
	public Mono<List<Entry>> days(LocalDate from, LocalDate to) {
		return this.zones.zone()
			.switchIfEmpty(Mono.error(() -> new NotNow("noZone")))
			.then(Mono.defer(() -> this.days.between(from, to).collectMap(SavedDay::date)))
			.flatMap(saved -> this.activities.between(from, to)
				.map(SavedActivity::activity)
				.collect(Collectors.groupingBy(Activity::day))
				.map(began -> entries(from, to, saved, began)));
	}

	@Override
	public Mono<List<String>> kinds() {
		return this.activities.recordedKinds().sort().collectList();
	}

	private static List<Entry> entries(LocalDate from, LocalDate to, Map<LocalDate, SavedDay> saved,
			Map<LocalDate, List<Activity>> began) {
		return from.datesUntil(to.plusDays(1))
			.map(date -> new Entry(saved.getOrDefault(date, SavedDay.none(date)), began.getOrDefault(date, List.of())))
			.toList();
	}

}
