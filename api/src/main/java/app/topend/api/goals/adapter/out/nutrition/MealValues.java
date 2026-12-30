package app.topend.api.goals.adapter.out.nutrition;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Measure;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Source;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.DayTarget;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Energy and macros of the days with a meal, and the energy against the day's target (R131). */
@Component
public class MealValues implements ValueSource {

	private final ConsumptionUseCase meals;

	private final TargetsUseCase targets;

	public MealValues(ConsumptionUseCase meals, TargetsUseCase targets) {
		this.meals = meals;
		this.targets = targets;
	}

	@Override
	public Source source() {
		return Source.meals;
	}

	/** The targets are asked for only when something is held against them. */
	@Override
	public Mono<Found> read(Wanted wanted) {
		boolean balance = wanted.measured().stream().anyMatch(each -> each.measure() == Measure.energyBalance);
		Mono<Map<LocalDate, Long>> targetKcal = balance ? this.targets.targets(wanted.from(), wanted.today())
			.map(days -> days.stream().collect(Collectors.toMap(DayTarget::date, DayTarget::kcal)))
				: Mono.just(Map.of());
		return Mono.zip(this.meals.days(wanted.from(), wanted.today(), wanted.zone()), targetKcal).map(read -> {
			List<ConsumptionUseCase.Day> eaten = read.getT1().stream().filter(day -> !day.meals().isEmpty()).toList();
			return new Found(Readings.of(wanted.measured()
				.stream()
				.collect(Collectors.toMap(Function.identity(),
						measured -> Series.of(eaten.stream()
							.collect(Collectors.toMap(ConsumptionUseCase.Day::date,
									day -> value(measured.measure(), day, read.getT2())))))),
					Map.of()), eaten.isEmpty());
		});
	}

	private static double value(Measure measure, ConsumptionUseCase.Day day, Map<LocalDate, Long> targetKcal) {
		return switch (measure) {
			case energy -> day.totals().kcal();
			case energyBalance -> day.totals().kcal() - targetKcal.get(day.date());
			case protein -> day.totals().proteinG();
			case carbs -> day.totals().carbsG();
			case fat -> day.totals().fatG();
			default -> throw new IllegalArgumentException(measure + " does not come from meals");
		};
	}

}
