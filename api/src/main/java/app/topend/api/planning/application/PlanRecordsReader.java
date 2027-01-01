package app.topend.api.planning.application;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Objects;

import app.topend.api.planning.application.port.in.PlanRulesUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase;
import app.topend.api.planning.application.port.in.TrainingPlansUseCase.Plans;
import app.topend.api.planning.application.port.out.AimSource;
import app.topend.api.planning.application.port.out.FoodSource;
import app.topend.api.planning.application.port.out.WatchSource;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.PlanRecords;
import app.topend.api.planning.domain.WatchedDay;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Reads what a plan is built from, as it is now: the one place that gathers what is sent (R48, R163). */
@Component
public class PlanRecordsReader {

	private final TrainingPlansUseCase plans;

	private final PlanRulesUseCase rules;

	private final AimSource aims;

	private final FoodSource food;

	private final WatchSource watch;

	public PlanRecordsReader(TrainingPlansUseCase plans, PlanRulesUseCase rules, AimSource aims, FoodSource food,
			WatchSource watch) {
		this.plans = plans;
		this.rules = rules;
		this.aims = aims;
		this.food = food;
		this.watch = watch;
	}

	public Mono<PlanRecords> read() {
		return this.plans.plans().flatMap(this::read);
	}

	private Mono<PlanRecords> read(Plans plans) {
		LocalDate today = plans.today();
		LocalDate recent = today.minusDays(PlanRecords.SHORT - 1);
		LocalDate month = today.minusDays(PlanRecords.LONG - 1);
		return Mono
			.zip(this.aims.results(), this.food.weighIns(month, today), this.watch.days(month, today, plans.zone()),
					this.food.food(recent, today, plans.zone()), this.food.fixed(), this.rules.rules())
			.map(read -> {
				List<WatchedDay> days = read.getT3();
				return new PlanRecords(today, read.getT1(), read.getT2(),
						days.stream()
							.filter(day -> !day.date().isBefore(recent))
							.map(WatchedDay::night)
							.filter(Objects::nonNull)
							.toList(),
						days.stream().flatMap(day -> day.activities().stream()).toList(), read.getT4(), read.getT5(),
						read.getT6().stream().map(KeptRule::of).toList(),
						plans.confirmed().days().from(sundayBefore(today)));
			});
	}

	/** A hard day on the Sunday before this week counts for its Monday (R171). */
	private static LocalDate sundayBefore(LocalDate today) {
		return today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusDays(1);
	}

}
