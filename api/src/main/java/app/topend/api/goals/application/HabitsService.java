package app.topend.api.goals.application;

import java.time.Clock;
import java.util.List;

import app.topend.api.goals.application.port.in.HabitsUseCase;
import app.topend.api.goals.application.port.in.Saved;
import app.topend.api.goals.application.port.out.OrderStore;
import app.topend.api.goals.application.port.out.OwnerZone;
import app.topend.api.goals.application.port.out.RecordStore;
import app.topend.api.goals.domain.EntryDraft;
import app.topend.api.goals.domain.HabitDraft;
import app.topend.api.goals.domain.HabitVersion;
import app.topend.api.goals.domain.ListOrder;
import app.topend.api.goals.domain.Listed;
import app.topend.api.goals.domain.SavedHabit;
import app.topend.api.goals.domain.Session;
import app.topend.api.goals.domain.Tick;
import app.topend.api.goals.domain.Version.Action;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import reactor.core.publisher.Mono;

/** Every write appends one record; what a habit is now is worked out on read by {@link SavedHabit}. */
@Service
public class HabitsService implements HabitsUseCase {

	private final RecordStore<HabitVersion> versions;

	private final RecordStore<Tick> ticks;

	private final RecordStore<Session> sessions;

	private final Recording recording;

	@Autowired
	public HabitsService(RecordStore<HabitVersion> versions, RecordStore<Tick> ticks, RecordStore<Session> sessions,
			OrderStore orders, OwnerZone owner) {
		this(versions, ticks, sessions, orders, owner, Clock.systemUTC());
	}

	public HabitsService(RecordStore<HabitVersion> versions, RecordStore<Tick> ticks, RecordStore<Session> sessions,
			OrderStore orders, OwnerZone owner, Clock clock) {
		this.versions = versions;
		this.ticks = ticks;
		this.sessions = sessions;
		this.recording = new Recording(owner, orders, clock);
	}

	@Override
	public Mono<Habits> habits() {
		return this.recording.zone()
			.flatMap(zone -> Mono.zip(all(), this.recording.order(ListOrder.HABITS))
				.map(saved -> new Habits(this.recording.today(zone), zone.getId(),
						Listed.active(saved.getT1(), saved.getT2()), Listed.ended(saved.getT1()))));
	}

	private Mono<List<SavedHabit>> all() {
		return this.versions.all().collectList().map(SavedHabit::all);
	}

	private Mono<SavedHabit> live(String habitId) {
		return this.versions.of(habitId).collectList().map(SavedHabit::live);
	}

	@Override
	public Mono<Saved> create(String habitId, String versionId, HabitDraft draft, String author) {
		return this.recording.version(this.versions, habitId, versionId, Action.version, author, (saved, stamp) -> {
			Recording.requireNew(saved);
			return SavedHabit.first(Recording.required(draft), stamp);
		});
	}

	@Override
	public Mono<Saved> change(String habitId, String versionId, HabitDraft draft, String author) {
		return this.recording.version(this.versions, habitId, versionId, Action.version, author,
				(saved, stamp) -> SavedHabit.live(saved).change(Recording.required(draft), stamp));
	}

	@Override
	public Mono<Saved> end(String habitId, String versionId, String reason, String author) {
		return this.recording.version(this.versions, habitId, versionId, Action.end, author,
				(saved, stamp) -> SavedHabit.live(saved).ending(Recording.reason(reason), stamp));
	}

	@Override
	public Mono<Void> remove(String habitId, String versionId, String author) {
		return Recording.unlessGone(this.recording.version(this.versions, habitId, versionId, Action.removal, author,
				(saved, stamp) -> SavedHabit.live(saved).removal(stamp)));
	}

	@Override
	public Mono<Void> order(List<String> ids, String author) {
		return this.recording.saveOrder(ListOrder.HABITS, ids, all(), author);
	}

	@Override
	public Mono<Boolean> tick(String habitId, EntryDraft draft, String author) {
		return this.recording.entry(this.ticks, habitId, draft, author,
				(saved, arrival) -> live(habitId).map(habit -> draft.tick(habit, saved, arrival)));
	}

	@Override
	public Mono<Boolean> session(String habitId, EntryDraft draft, String author) {
		return this.recording.entry(this.sessions, habitId, draft, author,
				(saved, arrival) -> live(habitId).map(habit -> draft.session(habit, saved, arrival)));
	}

}
