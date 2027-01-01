package app.topend.api.planning.domain;

import java.util.List;

/**
 * An answer of the AI, unchecked: a part it left out or named wrongly is null.
 *
 * @param reason why a day plan differs from what is confirmed for the day (R180)
 */
public record Answer(List<PlannedDay> days, String reason) {
}
