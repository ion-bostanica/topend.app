package app.topend.api.goals.domain;

/** What a habit asks of a week (R138). */
public sealed interface Condition {

	/**
	 * Something that holds on a day, wanted on {@code days} days of the week; the limits are included.
	 *
	 * @param least the least value of the day, or null
	 * @param most the most value of the day, or null
	 */
	record OnDays(Double least, Double most, int days) implements Condition {

		public OnDays {
			if (least == null && most == null) {
				throw new IllegalArgumentException("least or most is required");
			}
			if (days < 1 || days > 7) {
				throw new IllegalArgumentException("days must be 1 to 7");
			}
		}

		/** Whether {@code value} holds; null while an amount that can still rise decides neither way. */
		Boolean holds(double value, boolean canRise) {
			if (this.most != null && value > this.most + Goal.TINY) {
				return false;
			}
			boolean reached = this.least == null || value >= this.least - Goal.TINY;
			boolean settled = !canRise || (reached && this.most == null);
			return settled ? reached : null;
		}

	}

	/** An amount to reach over the week. */
	record WeekTotal(double total) implements Condition {

		public WeekTotal {
			if (!(total > 0)) {
				throw new IllegalArgumentException("total must be above 0");
			}
		}

	}

}
