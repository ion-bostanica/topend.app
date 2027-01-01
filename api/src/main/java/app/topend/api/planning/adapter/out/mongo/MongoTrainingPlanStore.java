package app.topend.api.planning.adapter.out.mongo;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;
import java.util.stream.Collectors;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import app.topend.api.data.application.port.out.Records;
import app.topend.api.planning.application.port.out.TrainingPlanStore;
import app.topend.api.planning.domain.Aim;
import app.topend.api.planning.domain.Confirmed;
import app.topend.api.planning.domain.Days;
import app.topend.api.planning.domain.Effort;
import app.topend.api.planning.domain.KeptRule;
import app.topend.api.planning.domain.Overridden;
import app.topend.api.planning.domain.PlanKind;
import app.topend.api.planning.domain.PlannedSession;
import app.topend.api.planning.domain.TrainingPlanVersion;
import app.topend.api.planning.domain.TrainingPlanVersion.Action;
import app.topend.api.planning.domain.Written;
import com.mongodb.client.result.DeleteResult;
import org.springframework.data.annotation.Id;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.ReactiveMongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/** {@code training_plan_versions}: every version of every week and day plan (R174, R185). */
@Component
public class MongoTrainingPlanStore implements TrainingPlanStore, Records {

	static final String PLANS = "training_plan_versions";

	private final ReactiveMongoTemplate mongo;

	public MongoTrainingPlanStore(ReactiveMongoTemplate mongo) {
		this.mongo = mongo;
	}

	/**
	 * Dates and times of day are text, so that no time zone can move them.
	 *
	 * @param source ai for a proposal, typed for what the owner saved
	 */
	record PlanDocument(@Id String id, String planId, String after, Action action, PlanKind kind, String source,
			String savedOn, String zone, List<DayDocument> days, List<KeptRule> rules, List<Overridden> overridden,
			Written written, String author, Instant savedAt) {

		static PlanDocument of(TrainingPlanVersion version) {
			return new PlanDocument(version.id(), version.planId(), version.after(), version.action(), version.kind(),
					version.action() == Action.propose ? "ai" : "typed", version.savedOn().toString(), version.zone(),
					version.days()
						.sessions()
						.entrySet()
						.stream()
						.map(day -> new DayDocument(day.getKey().toString(),
								day.getValue().stream().map(SessionDocument::of).toList()))
						.toList(),
					version.rules(), version.overridden(), version.written(), version.author(), version.savedAt());
		}

		TrainingPlanVersion version() {
			return new TrainingPlanVersion(this.id, this.planId, this.after, this.action, this.kind,
					LocalDate.parse(this.savedOn), this.zone,
					Days.of(this.days.stream()
						.collect(Collectors.toMap(day -> LocalDate.parse(day.date()),
								day -> day.sessions().stream().map(SessionDocument::session).toList()))),
					this.rules, this.overridden, this.written, this.author, this.savedAt);
		}

	}

	record DayDocument(String date, List<SessionDocument> sessions) {
	}

	record SessionDocument(String start, String kind, int minutes, Effort effort, String reason, Aim aim) {

		static SessionDocument of(PlannedSession session) {
			return new SessionDocument(session.start().toString(), session.kind(), session.minutes(), session.effort(),
					session.reason(), session.aim());
		}

		PlannedSession session() {
			return new PlannedSession(LocalTime.parse(this.start), this.kind, this.minutes, this.effort, this.reason,
					this.aim);
		}

	}

	@Override
	public Mono<Void> add(TrainingPlanVersion version) {
		return this.mongo.insert(PlanDocument.of(version), PLANS).then();
	}

	@Override
	public Flux<TrainingPlanVersion> all() {
		return saved(new Query()).map(PlanDocument::version);
	}

	@Override
	public Flux<TrainingPlanVersion> setting(LocalDate from, LocalDate to) {
		return saved(Query.query(Criteria.where("action")
			.in(Action.confirm, Action.change, Action.remove)
			.and("days")
			.elemMatch(Criteria.where("date").gte(from.toString()).lte(to.toString())))).map(PlanDocument::version);
	}

	private Flux<PlanDocument> saved(Query query) {
		return this.mongo.find(query.with(Sort.by("savedAt", "_id")), PlanDocument.class, PLANS);
	}

	@Override
	public Part part() {
		return Part.plans;
	}

	/** Counts the plans that are confirmed; one that waits goes by itself. */
	@Override
	public Mono<Live> live() {
		return all().collectList().map(saved -> {
			Confirmed confirmed = Confirmed.of(saved);
			return Live.ofRulesAndPlans(saved.stream()
				.map(TrainingPlanVersion::planId)
				.distinct()
				.filter(planId -> !confirmed.ofPlan(planId, saved).dates().isEmpty())
				.count());
		});
	}

	@Override
	public List<Kind> kinds() {
		return List.of(new Kind("trainingPlanVersions", PLANS, List.of("savedAt"), saved(new Query()),
				this.mongo.remove(new Query(), PLANS).map(DeleteResult::getDeletedCount)));
	}

}
