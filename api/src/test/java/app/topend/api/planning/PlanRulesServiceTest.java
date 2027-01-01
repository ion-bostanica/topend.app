package app.topend.api.planning;

import java.util.List;
import java.util.stream.Stream;

import app.topend.api.device.Refused;
import app.topend.api.planning.application.port.in.Changed;
import app.topend.api.planning.application.port.in.RuleDraft;
import app.topend.api.planning.application.port.in.Unknown;
import app.topend.api.planning.domain.RuleVersion;
import app.topend.api.planning.domain.RuleVersion.Action;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Rules are saved with every version, in the owner's order (R49, R172, R178). */
class PlanRulesServiceTest {

	private static final String OWNER = World.OWNER;

	private final World world = new World();

	private static RuleDraft most(Integer most) {
		return new RuleDraft("most", null, null, most, null, null, null);
	}

	private static RuleDraft rest(Integer least, String... days) {
		return new RuleDraft("rest", least, List.of(days), null, null, null, null);
	}

	private static RuleDraft window(String from, String to, String... days) {
		return new RuleDraft("window", null, List.of(days), null, from, to, null);
	}

	private static RuleDraft text(String text) {
		return new RuleDraft("text", null, null, null, null, null, text);
	}

	private List<String> words() {
		return this.world.rules.rules().block().stream().map(version -> version.rule().words()).toList();
	}

	@Test
	void rulesAreMadeChangedOrderedAndRemovedAndEveryVersionStays() {
		this.world.rule("a", World.NO_TWO_HARD);
		this.world.rule("b", most(5));
		this.world.rule("c", text(" Long runs on Saturday "));
		this.world.rules.order(List.of("c", "b", "a"), OWNER).block();
		this.world.rule("d", rest(2, "SUNDAY", "SUNDAY"));
		this.world.rules.change("b", "b-2", "b-1", most(4), OWNER).block();
		assertThat(words()).containsExactly("Long runs on Saturday", "At most 4 sessions a week",
				"No two hard days in a row", "Rest days: at least 2 a week, and always Sunday");

		this.world.rules.remove("a", "a-2", "a-1", OWNER).block();
		assertThat(words()).hasSize(3).doesNotContain("No two hard days in a row");
		assertThat(this.world.ruleRecords).extracting(RuleVersion::id)
			.containsExactly("a-1", "b-1", "c-1", "d-1", "b-2", "a-2");
		assertThat(this.world.ruleRecords.getLast().action()).isEqualTo(Action.removal);
		assertThat(this.world.ruleRecords).isSortedAccordingTo((one, other) -> one.savedAt().compareTo(other.savedAt()))
			.extracting(RuleVersion::savedAt)
			.doesNotHaveDuplicates();
	}

	@Test
	void theSameIdSentTwiceSavesOnce() {
		assertThat(this.world.rules.create("a", "a-1", most(5), OWNER).block().repeated()).isFalse();
		assertThat(this.world.rules.create("a", "a-1", most(5), OWNER).block().repeated()).isTrue();
		assertThat(this.world.rules.change("a", "a-2", "a-1", most(4), OWNER).block().repeated()).isFalse();
		assertThat(this.world.rules.change("a", "a-2", "a-1", most(4), OWNER).block().repeated()).isTrue();
		assertThat(this.world.rules.remove("a", "a-3", "a-2", OWNER).block().repeated()).isFalse();
		assertThat(this.world.rules.remove("a", "a-3", "a-2", OWNER).block().repeated()).isTrue();
		assertThat(this.world.ruleRecords).hasSize(3);
		refused("versionId", this.world.rules.create("b", "a-1", text("x"), OWNER));
		refused("id", this.world.rules.create("a", "a-4", most(5), OWNER));
	}

	@Test
	void ofTwoDevicesThatChangeOrRemoveARuleAtOnceOneIsRefusedWithTheTime() {
		for (boolean removes : List.of(false, true)) {
			World world = new World();
			world.rule("a", most(5));
			Mono<?> phone = world.rules.change("a", "phone", "a-1", most(4), OWNER);
			Mono<?> laptop = removes ? world.rules.remove("a", "laptop", "a-1", OWNER)
					: world.rules.change("a", "laptop", "a-1", most(3), OWNER);

			List<Object> answers = Mono
				.zip(phone.cast(Object.class).onErrorResume(Mono::just),
						laptop.cast(Object.class).onErrorResume(Mono::just))
				.map(both -> List.of(both.getT1(), both.getT2()))
				.block();

			assertThat(answers).filteredOn(Changed.class::isInstance)
				.singleElement()
				.satisfies(changed -> assertThat(((Changed) changed).at())
					.isEqualTo(world.ruleRecords.getLast().savedAt()));
			assertThat(world.ruleRecords).hasSize(2);
		}
	}

	@Test
	void aRemovedOrUnknownRuleIsNotChanged() {
		this.world.rule("a", most(5));
		this.world.rules.remove("a", "a-2", "a-1", OWNER).block();

		assertThatThrownBy(() -> this.world.rules.change("a", "a-3", "a-1", most(4), OWNER).block())
			.isInstanceOf(Changed.class);
		assertThatThrownBy(() -> this.world.rules.change("a", "a-3", "a-2", most(4), OWNER).block())
			.isInstanceOf(Unknown.class);
		assertThatThrownBy(() -> this.world.rules.remove("b", "b-2", "b-1", OWNER).block()).isInstanceOf(Unknown.class);
	}

	@Test
	void aTypeTheOwnerHasOnceIsNotMadeTwiceAndNeverBecomesAnother() {
		this.world.rule("a", most(5));
		this.world.rule("t", text("One"));
		this.world.rule("u", text("Two"));

		refused("type", this.world.rules.create("b", "b-1", most(4), OWNER));
		refused("type", this.world.rules.change("a", "a-2", "a-1", text("x"), OWNER));
		this.world.rules.remove("a", "a-2", "a-1", OWNER).block();
		this.world.rule("b", most(4));
	}

	@Test
	void anOrderNamesEveryRuleOnce() {
		this.world.rule("a", most(5));
		this.world.rule("b", text("One"));

		refused("ids", this.world.rules.order(List.of("a"), OWNER));
		refused("ids", this.world.rules.order(List.of("a", "b", "b"), OWNER));
		refused("ids", this.world.rules.order(null, OWNER));
		this.world.rules.order(List.of("gone", "b", "a"), OWNER).block();
		assertThat(this.world.orderRecords.getLast().ids()).containsExactly("b", "a");
	}

	static Stream<Arguments> drafts() {
		return Stream.of(Arguments.of("type", new RuleDraft("other", null, null, null, null, null, null)),
				Arguments.of("most", most(0)), Arguments.of("most", most(22)), Arguments.of("most", most(null)),
				Arguments.of("least", rest(null)), Arguments.of("least", rest(7)), Arguments.of("least", rest(0, "MONDAY")),
				Arguments.of("days", rest(1, "Montag")),
				Arguments.of("days",
						rest(null, "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY")),
				Arguments.of("from", window("9:00", "10:00", "MONDAY")), Arguments.of("to", window("09:00", "24:00", "MONDAY")),
				Arguments.of("to", window("09:00", "09:00", "MONDAY")), Arguments.of("days", window("09:00", "10:00")),
				Arguments.of("text", text(" ")), Arguments.of("text", text("a".repeat(301))));
	}

	@ParameterizedTest
	@MethodSource("drafts")
	void aRuleThatCannotBeIsRefusedWithItsField(String code, RuleDraft draft) {
		refused(code, this.world.rules.create("a", "a-1", draft, OWNER));
		assertThat(this.world.ruleRecords).isEmpty();
	}

	private static void refused(String code, Mono<?> saving) {
		assertThatThrownBy(saving::block)
			.isInstanceOfSatisfying(Refused.class, refused -> assertThat(refused.code()).isEqualTo(code));
	}

}
