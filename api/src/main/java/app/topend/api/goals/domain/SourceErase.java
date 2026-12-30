package app.topend.api.goals.domain;

import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.stream.Collectors;

/**
 * A note that the owner erased the records of a source (R142).
 *
 * @param savedAt just before the erase began
 * @param undone the instant of the erase that was undone, or null while it stands
 */
public record SourceErase(String id, Source source, Instant savedAt, Instant undone) {

	/** The note that an undo of the erase of {@code erasedAt} changes; empty when it did so before. */
	public static Optional<SourceErase> undo(List<SourceErase> notes, Source source, Instant erasedAt) {
		List<SourceErase> ofSource = notes.stream().filter(note -> note.source() == source).toList();
		if (ofSource.stream().anyMatch(note -> erasedAt.equals(note.undone()))) {
			return Optional.empty();
		}
		return ofSource.stream()
			.filter(note -> note.undone() == null && !note.savedAt().isAfter(erasedAt))
			.max(Comparator.comparing(SourceErase::savedAt))
			.map(note -> new SourceErase(note.id(), source, note.savedAt(), erasedAt));
	}

	/** When each source was erased last, of the erases that stand. */
	public static Map<Source, Instant> standing(List<SourceErase> notes) {
		return notes.stream()
			.filter(note -> note.undone() == null)
			.collect(Collectors.toMap(SourceErase::source, SourceErase::savedAt,
					(one, other) -> one.isAfter(other) ? one : other));
	}

}
