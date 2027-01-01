package app.topend.api.planning.adapter.out.ai;

import java.util.List;

import app.topend.api.planning.domain.Effort;
import com.fasterxml.jackson.annotation.JsonPropertyDescription;

/** What the model returns; the service checks all of it. */
record WrittenPlan(@JsonPropertyDescription("Every day of the task, once") List<Day> days,
		@JsonPropertyDescription("Of a plan for one day that differs from the confirmed one: why, in at most 160 "
				+ "characters. Else empty") String reason) {

	record Day(@JsonPropertyDescription("The date as yyyy-MM-dd") String date,
			@JsonPropertyDescription("None for a rest day, at most three") List<Session> sessions) {
	}

	record Session(@JsonPropertyDescription("Start time as HH:mm") String start,
			@JsonPropertyDescription("What is trained, in a few words") String kind,
			@JsonPropertyDescription("Length in minutes") Integer minutes, Effort effort,
			@JsonPropertyDescription("Why it is there, in at most 160 characters") String reason,
			@JsonPropertyDescription("The label of the goal or habit it serves, for example g1") String serves) {
	}

}
