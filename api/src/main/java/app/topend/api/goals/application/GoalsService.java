package app.topend.api.goals.application;

import java.time.Clock;
import java.util.List;

import app.topend.api.goals.application.port.in.GoalsUseCase;
import app.topend.api.goals.application.port.in.Saved;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.application.port.out.RecordStore;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.GoalDraft;
import app.topend.api.goals.domain.GoalVersion;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.SavedGoal;
import app.topend.api.goals.domain.TypedNumber;
import app.topend.api.goals.domain.Version.Action;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; what a goal is now is worked out on read by {@link SavedGoal}. */
@Service
public class GoalsService implements GoalsUseCase {

	private final RecordStore<GoalVersion> versions;

	private final RecordStore<TypedNumber> numbers;

	private final Recording recording;

	@Autowired
	public GoalsService(RecordStore<GoalVersion> versions, RecordStore<TypedNumber> numbers, OrderStore orders,
			OwnerZone owner) {
		this(versions, numbers, orders, owner, Clock.systemUTC());
	}

	public GoalsService(RecordStore<GoalVersion> versions, RecordStore<TypedNumber> numbers, OrderStore orders,
			OwnerZone owner, Clock clock) {
		this.versions = versions;
		this.numbers = numbers;
		this.recording = new Recording(owner, orders, clock);
	}

	@Override
	public Mono<Goals> goals() {
		return this.recording.zone()
			.flatMap(zone -> Mono.zip(all(), this.recording.order(ListOrder.GOALS))
				.map(saved -> new Goals(this.recording.today(zone), zone.getId(),
						Listed.active(saved.getT1(), saved.getT2()), Listed.ended(saved.getT1()))));
	}

	private Mono<List<SavedGoal>> all() {
		return this.versions.all().collectList().map(SavedGoal::all);
	}

	@Override
	public Mono<Saved> create(String goalId, String versionId, GoalDraft draft, String author) {
		return this.recording.version(this.versions, goalId, versionId, Action.version, author, (saved, stamp) -> {
			Recording.requireNew(saved);
			return SavedGoal.first(Recording.required(draft), stamp);
		});
	}

	@Override
	public Mono<Saved> change(String goalId, String versionId, GoalDraft draft, String author) {
		return this.recording.version(this.versions, goalId, versionId, Action.version, author,
				(saved, stamp) -> SavedGoal.live(saved).change(Recording.required(draft), stamp));
	}

	@Override
	public Mono<Saved> end(String goalId, String versionId, String reason, String author) {
		return this.recording.version(this.versions, goalId, versionId, Action.end, author,
				(saved, stamp) -> SavedGoal.live(saved).ending(Recording.reason(reason), stamp));
	}

	@Override
	public Mono<Void> remove(String goalId, String versionId, String author) {
		return Recording.unlessGone(this.recording.version(this.versions, goalId, versionId, Action.removal, author,
				(saved, stamp) -> SavedGoal.live(saved).removal(stamp)));
	}

	@Override
	public Mono<Void> order(List<String> ids, String author) {
		return this.recording.saveOrder(ListOrder.GOALS, ids, all(), author);
	}

	@Override
	public Mono<Boolean> number(String goalId, EntryDraft draft, String author) {
		return this.recording.entry(this.numbers, goalId, draft, author,
				(saved, arrival) -> this.versions.of(goalId)
					.collectList()
					.map(SavedGoal::live)
					.map(goal -> draft.number(goal, saved, arrival)));
	}

}
