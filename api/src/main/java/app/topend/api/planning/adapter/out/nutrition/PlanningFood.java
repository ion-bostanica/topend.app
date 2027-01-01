package app.topend.api.planning.adapter.out.nutrition;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.domain.Meal;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.planning.application.port.out.FoodSource;
import app.topend.api.planning.domain.DayType;
import app.topend.api.planning.domain.Fixed;
import app.topend.api.planning.domain.Food;
import app.topend.api.planning.domain.Weighed;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The sums of each day, its target and the weights; meals, foods and body data stay behind (R163). */
@Component
public class PlanningFood implements FoodSource {

	private final ConsumptionUseCase meals;

	private final TargetsUseCase targets;

	private final WeighInsUseCase weighIns;

	public PlanningFood(ConsumptionUseCase meals, TargetsUseCase targets, WeighInsUseCase weighIns) {
		this.meals = meals;
		this.targets = targets;
		this.weighIns = weighIns;
	}

	@Override
	public Mono<List<Food>> food(LocalDate from, LocalDate to, ZoneId zone) {
		return Mono.zip(this.meals.days(from, to, zone), this.targets.targets(from, to), (days, targets) -> {
			Map<LocalDate, ConsumptionUseCase.Day> eaten = days.stream()
				.filter(day -> !day.meals().isEmpty())
				.collect(Collectors.toMap(ConsumptionUseCase.Day::date, Function.identity()));
			return targets.stream()
				.map(target -> new Food(target.date(), type(target.dayType()), eaten(eaten.get(target.date())),
						target(target)))
				.toList();
		});
	}

	private static Food.Sum eaten(ConsumptionUseCase.Day day) {
		if (day == null) {
			return null;
		}
		Meal.Totals totals = day.totals();
		return new Food.Sum(totals.kcal(), totals.proteinG(), totals.carbsG(), totals.fatG());
	}

	private static Food.Sum target(DayTarget target) {
		return new Food.Sum(target.kcal(), target.proteinG(), target.carbsG(), target.fatG());
	}

	private static DayType type(app.topend.api.nutrition.domain.targets.DayType type) {
		return DayType.valueOf(type.name());
	}

	@Override
	public Mono<List<Weighed>> weighIns(LocalDate from, LocalDate to) {
		return this.weighIns.weighIns()
			.map(all -> all.stream()
				.filter(each -> !each.date().isBefore(from) && !each.date().isAfter(to))
				.map(each -> new Weighed(each.date(), each.kg()))
				.sorted(Comparator.comparing(Weighed::date))
				.toList());
	}

	@Override
	public Mono<Fixed> fixed() {
		return this.targets.settings()
			.map(TargetsUseCase.Settings::current)
			.map(settings -> new Fixed(settings.week().stream().map(PlanningFood::type).toList(),
					settings.fastingWindows()
						.stream()
						.map(window -> new Fixed.Fast(window.startDay(), window.startTime(), window.hours()))
						.toList()));
	}

}
