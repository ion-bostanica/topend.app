package app.topend.api.goals.domain;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;

import app.topend.api.device.Refused;

/** A goal or habit in its list, whose order is the owner's (R136). */
public interface Listed {

	String id();

	/** What the owner calls it, or what it measures. */
	String name();

	/** The day it was finished or stopped, or null while it is active. */
	LocalDate endedOn();

	default boolean active() {
		return endedOn() == null;
	}

	default void requireActive() {
		if (!active()) {
			throw new Refused("ended");
		}
	}

	/** The active ones in the owner's order; those it does not name come last, the oldest first. */
	static <L extends Listed> List<L> active(List<L> all, List<String> order) {
		return all.stream().filter(Listed::active).sorted(Comparator.comparingInt(each -> {
			int place = order.indexOf(each.id());
			return place < 0 ? order.size() : place;
		})).toList();
	}

	/** The ended ones, the one ended last first. */
	static <L extends Listed> List<L> ended(List<L> all) {
		return all.stream()
			.filter(each -> !each.active())
			.sorted(Comparator.comparing(Listed::endedOn).reversed())
			.toList();
	}

	/**
	 * The order to save. It has to name every active one once; an id that was ended, removed or erased
	 * since the owner's screen was read is left out.
	 */
	static List<String> order(List<String> ids, List<? extends Listed> all) {
		List<String> active = all.stream().filter(Listed::active).map(Listed::id).toList();
		if (ids == null || new HashSet<>(ids).size() < ids.size() || !ids.containsAll(active)) {
			throw new Refused("ids");
		}
		return ids.stream().filter(active::contains).toList();
	}

}
