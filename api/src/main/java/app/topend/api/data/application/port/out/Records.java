package app.topend.api.data.application.port.out;

import java.util.List;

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
	 */
	record Live(List<String> plans, boolean bodyData, long meals, long days) {

		/** For records the owner never sees by themselves, such as proposals and photos. */
		public static final Live NOTHING = new Live(List.of(), false, 0, 0);

		public static Live ofPlans(List<String> names) {
			return new Live(List.copyOf(names), false, 0, 0);
		}

		public static Live ofBodyData(boolean present) {
			return new Live(List.of(), present, 0, 0);
		}

		public static Live ofMeals(long count) {
			return new Live(List.of(), false, count, 0);
		}

		public static Live ofDays(long count) {
			return new Live(List.of(), false, 0, count);
		}

	}

}
