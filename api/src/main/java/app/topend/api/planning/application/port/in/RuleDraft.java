package app.topend.api.planning.application.port.in;

import java.time.DayOfWeek;
import java.time.LocalTime;
import java.util.List;

import app.topend.api.device.Refused;
import app.topend.api.planning.domain.RuleForm;
import app.topend.api.planning.domain.RuleForm.Type;

/**
 * A rule as the device sent it.
 *
 * @param days weekdays by their English name in capitals
 */
public record RuleDraft(String type, Integer least, List<String> days, Integer most, String from, String to,
		String text) {

	static final int LONGEST_TEXT = 300;

	/** Three sessions on each day of a week. */
	static final int MOST_SESSIONS = 21;

	/** The fields of its type; the others are left out. */
	public RuleForm form() {
		Type type = Sent.oneOf(Type.values(), this.type, "type");
		return switch (type) {
			case hard -> new RuleForm(type, null, null, null, null, null, null);
			case rest -> rest();
			case most -> {
				if (this.most == null || this.most < 1 || this.most > MOST_SESSIONS) {
					throw new Refused("most");
				}
				yield new RuleForm(type, null, null, this.most, null, null, null);
			}
			case window -> window();
			case text -> {
				if (this.text == null || this.text.isBlank() || this.text.strip().length() > LONGEST_TEXT) {
					throw new Refused("text");
				}
				yield new RuleForm(type, null, null, null, null, null, this.text.strip());
			}
		};
	}

	/** Seven rest days leave no day for a session. */
	private RuleForm rest() {
		List<DayOfWeek> always = weekdays();
		if (this.least == null ? always.isEmpty() : this.least < 1 || this.least > 6) {
			throw new Refused("least");
		}
		if (always.size() == 7) {
			throw new Refused("days");
		}
		return new RuleForm(Type.rest, this.least, always, null, null, null, null);
	}

	private RuleForm window() {
		LocalTime start = Sent.time(this.from, "from");
		LocalTime end = Sent.time(this.to, "to");
		if (start.equals(end)) {
			throw new Refused("to");
		}
		List<DayOfWeek> on = weekdays();
		if (on.isEmpty()) {
			throw new Refused("days");
		}
		return new RuleForm(Type.window, null, on, null, start.toString(), end.toString(), null);
	}

	private List<DayOfWeek> weekdays() {
		return this.days == null ? List.of()
				: this.days.stream()
					.map(day -> Sent.oneOf(DayOfWeek.values(), day, "days"))
					.distinct()
					.sorted()
					.toList();
	}

}
