package app.topend.api.planning.domain;

import java.time.LocalDate;
import java.util.List;

/** One day as the AI answered it, unchecked. */
public record PlannedDay(LocalDate date, List<PlannedSession> sessions) {
}
