package app.topend.api.goals.adapter.out.erase;

import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.EraseSteps;
import app.topend.api.goals.application.port.out.SourceEraseStore;
import app.topend.api.goals.domain.Source;
import app.topend.api.goals.domain.SourceErase;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import reactor.core.publisher.Mono;

/**
 * Notes an erase of meals, plans or targets, so that a goal or habit on them can say why it has no result
 * (R142). The watch's module tells of its own erase.
 */
@Configuration
public class SourceEraseSteps {

	@Bean
	EraseSteps mealsErased(SourceEraseStore notes) {
		return new Noted(Part.meals, Source.meals, notes, Clock.systemUTC());
	}

	@Bean
	EraseSteps plansErased(SourceEraseStore notes) {
		return new Noted(Part.care, Source.plans, notes, Clock.systemUTC());
	}

	@Bean
	EraseSteps weighInsErased(SourceEraseStore notes) {
		return new Noted(Part.targets, Source.weighIns, notes, Clock.systemUTC());
	}

	public record Noted(Part part, Source source, SourceEraseStore notes, Clock clock) implements EraseSteps {

		@Override
		public Mono<Void> beforeErase(Part asked) {
			return Mono.defer(() -> this.notes.save(new SourceErase(UUID.randomUUID().toString(), this.source,
					this.clock.instant().truncatedTo(ChronoUnit.MILLIS), null)));
		}

		@Override
		public Mono<Void> afterUndo(Instant erasedAt) {
			return this.notes.all()
				.collectList()
				.flatMap(all -> Mono.justOrEmpty(SourceErase.undo(all, this.source, erasedAt)))
				.flatMap(this.notes::save);
		}

	}

}
