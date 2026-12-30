package app.topend.api.goals.application.port.out;

import java.util.List;

import app.topend.api.goals.domain.PlanSeen;
import reactor.core.publisher.Mono;

/** The plans and routines that were not removed, ended ones too. */
public interface PlansSeen {

	Mono<List<PlanSeen>> plans();

}
