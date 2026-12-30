package app.topend.api.goals.adapter.out.nutrition;

import java.time.LocalDate;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import app.topend.api.goals.application.port.out.ValueSource;
import app.topend.api.goals.domain.Readings;
import app.topend.api.goals.domain.Series;
import app.topend.api.goals.domain.Source;
import app.topend.api.nutrition.application.port.in.WeighInsUseCase;
import app.topend.api.nutrition.domain.weight.WeighIns;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** Body weight by day, from the weigh-ins of nutrition (R43). */
@Component
public class WeighInValues implements ValueSource {

	private final WeighInsUseCase weighIns;

	public WeighInValues(WeighInsUseCase weighIns) {
		this.weighIns = weighIns;
	}

	@Override
	public Source source() {
		return Source.weighIns;
	}

	@Override
	public Mono<Found> read(Wanted wanted) {
		return this.weighIns.weighIns().map(weighed -> {
			Map<LocalDate, Double> kg = weighed.stream()
				.filter(each -> !each.date().isBefore(wanted.from()) && !each.date().isAfter(wanted.today()))
				.collect(Collectors.toMap(WeighIns.Weighed::date, WeighIns.Weighed::kg));
			return new Found(Readings.of(wanted.measured()
				.stream()
				.collect(Collectors.toMap(Function.identity(), measured -> Series.of(kg))), Map.of()),
					weighed.isEmpty());
		});
	}

}
