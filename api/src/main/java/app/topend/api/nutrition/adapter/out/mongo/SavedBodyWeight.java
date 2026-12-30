package app.topend.api.nutrition.adapter.out.mongo;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;

import app.topend.api.nutrition.application.port.out.BodyWeightPort;
import app.topend.api.nutrition.application.port.out.ProfileStore;
import app.topend.api.nutrition.application.port.out.WeighInStore;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.weight.WeighIns;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

/** The weigh-ins together with the weights typed with the profile, read once for any range (R80). */
@Component
public class SavedBodyWeight implements BodyWeightPort {

	private final WeighInStore weighIns;

	private final ProfileStore profiles;

	public SavedBodyWeight(WeighInStore weighIns, ProfileStore profiles) {
		this.weighIns = weighIns;
		this.profiles = profiles;
	}

	@Override
	public Mono<Map<LocalDate, DayTarget.BodyWeight>> weightsBetween(LocalDate from, LocalDate to) {
		return Mono.zip(this.weighIns.all().collectList(), this.profiles.history().collectList(), WeighIns::new)
			.map(saved -> {
				Map<LocalDate, DayTarget.BodyWeight> weights = new HashMap<>();
				from.datesUntil(to.plusDays(1))
					.forEach(date -> saved.on(date).ifPresent(weight -> weights.put(date, weight)));
				return weights;
			});
	}

}
