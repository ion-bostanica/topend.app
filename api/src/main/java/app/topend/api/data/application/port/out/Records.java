package app.topend.api.data.application.port.out;

import java.util.List;
import java.util.stream.Stream;

import app.topend.api.data.application.port.in.DataUseCase.Part;
import reactor.core.publisher.Flux;
import reactor.core.publisher.Mono;

/**
 * A store of owner records, as export and erasure see it. Every store of every feature that keeps
 * owner records is a bean of this type (R68, R95).
 */
public interface Records {

	/** The part these records are erased with; never {@link Part#all}. */
	Part part();

	/** Every collection the store writes, each as one kind. */
	List<Kind> kinds();

	/** What the owner sees of this store now. */
	Mono<Live> live();

	/**
	 * One kind of record, kept in one Mongo collection.
	 *
	 * @param name its file in the export and its key in the erase count
	 * @param collection the Mongo collection that holds this kind and no other
	 * @param savedAt the document fields that tell when a record was saved: the first one that is
	 * not null counts
	 * @param all every record, for the export; {@link Photo}s when {@code photos} is set
	 * @param erase deletes every record and answers how many there were
	 */
	record Kind(String name, String collection, List<String> savedAt, Flux<?> all, Mono<Long> erase,
			boolean photos) {

		public Kind(String name, String collection, List<String> savedAt, Flux<?> all, Mono<Long> erase) {
			this(name, collection, savedAt, all, erase, false);
		}

	}

	record Photo(String id, byte[] jpeg) {
	}

	/**
	 * What is live in a store, in the words the question before an undo needs.
	 *
	 * @param plans the names of the plans and routines
	 * @param bodyData whether there is a profile or a change of the target settings
	 * @param meals how many meals count
	 * @param days how many days have a night or an activity
	 * @param goals the names of the goals
	 * @param habits the names of the habits
	 * @param privateEntries how many tracks of dependency tracking and uses of them there are; never a
	 * name (R149)
	 * @param rulesAndPlans how many plan rules and confirmed training plans there are
	 */
	record Live(List<String> plans, boolean bodyData, long meals, long days, List<String> goals,
			List<String> habits, long privateEntries, long rulesAndPlans) {

		/** For records the owner never sees by themselves, such as proposals and photos. */
		public static final Live NOTHING = new Live(List.of(), false, 0, 0, List.of(), List.of(), 0, 0);

		public static Live ofPlans(List<String> names) {
			return new Live(List.copyOf(names), false, 0, 0, List.of(), List.of(), 0, 0);
		}

		public static Live ofBodyData(boolean present) {
			return new Live(List.of(), present, 0, 0, List.of(), List.of(), 0, 0);
		}

		public static Live ofMeals(long count) {
			return new Live(List.of(), false, count, 0, List.of(), List.of(), 0, 0);
		}

		public static Live ofDays(long count) {
			return new Live(List.of(), false, 0, count, List.of(), List.of(), 0, 0);
		}

		public static Live ofGoals(List<String> names) {
			return new Live(List.of(), false, 0, 0, List.copyOf(names), List.of(), 0, 0);
		}

		public static Live ofHabits(List<String> names) {
			return new Live(List.of(), false, 0, 0, List.of(), List.copyOf(names), 0, 0);
		}

		public static Live ofPrivateEntries(long count) {
			return new Live(List.of(), false, 0, 0, List.of(), List.of(), count, 0);
		}

		public static Live ofRulesAndPlans(long count) {
			return new Live(List.of(), false, 0, 0, List.of(), List.of(), 0, count);
		}

		public Live and(Live other) {
			return new Live(both(this.plans, other.plans), this.bodyData || other.bodyData, this.meals + other.meals,
					this.days + other.days, both(this.goals, other.goals), both(this.habits, other.habits),
					this.privateEntries + other.privateEntries, this.rulesAndPlans + other.rulesAndPlans);
		}

		private static List<String> both(List<String> some, List<String> others) {
			return Stream.concat(some.stream(), others.stream()).toList();
		}

	}

}
