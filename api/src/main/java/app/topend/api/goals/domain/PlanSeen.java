package app.topend.api.goals.domain;

import java.time.LocalDate;

/**
 * A plan or routine a goal or habit can be about.
 *
 * @param kind medication, supplement or routine
 * @param lastDay null when it has none
 */
public record PlanSeen(String id, String name, String kind, LocalDate lastDay, boolean ended) {
}
