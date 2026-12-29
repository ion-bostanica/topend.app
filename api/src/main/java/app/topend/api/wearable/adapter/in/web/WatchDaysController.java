package app.topend.api.wearable.adapter.in.web;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;

import app.topend.api.wearable.adapter.in.web.GarminController.GarminAnswer;
import app.topend.api.wearable.application.port.in.SyncUseCase;
import app.topend.api.wearable.application.port.in.WatchDaysUseCase;
import app.topend.api.wearable.domain.Activity;
import app.topend.api.wearable.domain.BodyBattery;
import app.topend.api.wearable.domain.Hrv;
import app.topend.api.wearable.domain.Night;
import app.topend.api.wearable.domain.WatchDay;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;

/** The saved nights and activities by day (R73), and one day fetched again (R125). */
@RestController
public class WatchDaysController {

	static final int MAX_DAYS = 31;

	private final WatchDaysUseCase days;

	private final SyncUseCase sync;

	public WatchDaysController(WatchDaysUseCase days, SyncUseCase sync) {
		this.days = days;
		this.sync = sync;
	}

	@GetMapping("/wearable/days")
	public Mono<List<DayAnswer>> days(@RequestParam LocalDate from, @RequestParam LocalDate to) {
		if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) >= MAX_DAYS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "from..to must be 1 to " + MAX_DAYS + " days");
		}
		return this.days.days(from, to).map(entries -> entries.stream().map(DayAnswer::of).toList());
	}

	@PostMapping("/wearable/days/{date}/fetch")
	@ResponseStatus(HttpStatus.ACCEPTED)
	public Mono<GarminAnswer> fetchAgain(@PathVariable LocalDate date) {
		return this.sync.fetchAgain(date).map(GarminAnswer::of);
	}

	/** @param savedAt null when the day was never fetched */
	record DayAnswer(LocalDate date, Instant savedAt, boolean complete, Night night, Integer napMin, Hrv hrv,
			BodyBattery bodyBattery, Integer restingHeartRate, List<ActivityAnswer> activities) {

		static DayAnswer of(WatchDaysUseCase.Entry entry) {
			WatchDay day = entry.day().day();
			return new DayAnswer(day.date(), entry.day().savedAt(), entry.day().complete(), day.night(), day.napMin(),
					day.hrv(), day.bodyBattery(), day.restingHeartRate(),
					entry.activities().stream().map(ActivityAnswer::of).toList());
		}

	}

	/** @param kcal without its resting part, as a day's target counts it (R119) */
	record ActivityAnswer(String id, String kind, Instant start, Long seconds, Double meters, Integer kcal,
			Integer averageHeartRate, Integer highestHeartRate, Double load, Double aerobicEffect,
			Double anaerobicEffect, String effectLabel) {

		static ActivityAnswer of(Activity activity) {
			return new ActivityAnswer(activity.id(), activity.kind(), activity.start(), activity.seconds(),
					activity.meters(), activity.activeKcal(), activity.averageHeartRate(), activity.highestHeartRate(),
					activity.load(), activity.aerobicEffect(), activity.anaerobicEffect(), activity.effectLabel());
		}

	}

}
