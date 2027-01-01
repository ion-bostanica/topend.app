package app.topend.api.planning.domain;

/**
 * A goal or habit that was not removed, with what the app needs to name it as Goals does.
 *
 * @param active false once it was finished or stopped
 * @param name what the owner calls it, or null where its measure says it all
 * @param measure as the form of goals names it; {@code training} with its {@code kind} and {@code how}
 * @param way days or week, of a habit alone, as are {@code op}, {@code amount} and {@code days}
 */
public record Named(Aim aim, boolean active, String name, String measure, String kind, String how, String unit,
		String way, String op, Double amount, Integer days) {
}
