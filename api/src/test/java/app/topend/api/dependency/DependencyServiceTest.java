package app.topend.api.dependency;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import app.topend.api.dependency.application.port.in.DependencyUseCase;
import app.topend.api.dependency.application.port.in.DependencyUseCase.Place;
import app.topend.api.dependency.application.port.in.NoZone;
import app.topend.api.dependency.domain.TrackDraft;
import app.topend.api.dependency.domain.TrackVersion;
import app.topend.api.dependency.domain.TrackVersion.Action;
import app.topend.api.dependency.domain.Use;
import app.topend.api.dependency.domain.UseDraft;
import app.topend.api.device.Refused;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** What a track and a use save, and what is refused (R46, R144, R152, R154, R158). */
class DependencyServiceTest {

	private final World world = new World();

	@BeforeEach
	void tracks() {
		this.world.create("t", World.stop("2026-12-01T12:00"));
		this.world.pass(Duration.ofMinutes(1));
		this.world.create("c", World.cut(6, "week"));
		this.world.pass(Duration.ofHours(1));
	}

	private static void refused(String code, Mono<?> call) {
		assertThatThrownBy(call::block).isInstanceOfSatisfying(Refused.class,
				refused -> assertThat(refused.code()).isEqualTo(code));
	}

	private Mono<Boolean> send(String track, String id, String about, Long ageMs, Instant at, Double amount,
			Boolean removed) {
		return this.world.service.use(track, new UseDraft(id, null, about, ageMs, at, amount, removed), World.OWNER);
	}

	private Mono<?> made(TrackDraft draft) {
		return this.world.service.create("new", "new-1", draft, World.OWNER);
	}

	private static TrackDraft own(Double... own) {
		return World.stop("2026-12-01T12:00", own);
	}

	@Test
	void aUseBeforeTheStartAheadOrWithoutAnAmountIsRefused() {
		Instant now = this.world.now;
		refused("before", send("t", "u", null, null, World.at("2026-12-01T11:59"), null, null));
		refused("ahead", send("t", "u", null, null, now.plusSeconds(1), null, null));
		refused("ahead", send("t", "u", null, -1L, now, null, null));
		refused("at", send("t", "u", null, null, null, null, null));
		refused("id", send("t", "not an id", null, null, now, null, null));
		for (Double amount : new Double[] { null, 0.0, -1.0, Double.NaN, Double.POSITIVE_INFINITY }) {
			refused("amount", send("c", "u", null, null, now, amount, null));
		}
		assertThat(this.world.uses.records).isEmpty();
	}

	@Test
	void aTrackThatCannotBeIsRefusedAtItsField() {
		refused("version", made(null));
		refused("kind", made(new TrackDraft("both", "x", null, null, null, null, null)));
		refused("name", made(new TrackDraft("stop", "  ", null, null, null, null, null)));
		refused("name", made(new TrackDraft("stop", "x".repeat(61), null, null, null, null, null)));
		refused("unit", made(new TrackDraft("stop", "x", "u".repeat(21), null, null, null, null)));
		refused("from", made(new TrackDraft("stop", "x", null, this.world.now.plusSeconds(1), null, null, null)));
		refused("max", made(World.cut(0, "week")));
		refused("max", made(new TrackDraft("cut", "x", null, null, null, null, "week")));
		refused("per", made(World.cut(6, "month")));
		for (double days : new double[] { 0, -1, 1.5, 7, 365, 10_000 }) {
			refused("own", made(own(days)));
		}
		refused("own", made(own(14.0, 14.0)));
		refused("id", this.world.service.create("t", "t-9", World.stop("2026-12-01T12:00"), World.OWNER));
	}

	@Test
	void aTrackWithoutAStartBeginsInTheMinuteItIsMade() {
		this.world.now = World.at("2026-12-30T15:00").plusSeconds(40);
		made(World.cut(6, "week")).block();
		assertThat(this.world.track("new").track().from()).isEqualTo(World.at("2026-12-30T15:00"));
		this.world.use("new", "u", "2026-12-30T15:00", 1.0);
	}

	@Test
	void aChangeKeepsKindAndStartAndEveryVersionStays() {
		refused("kind", this.world.service.change("t", "t-2", World.cut(6, "week"), World.OWNER));
		refused("from", this.world.service.change("t", "t-2", World.stop("2026-12-02T12:00"), World.OWNER));

		TrackDraft renamed = new TrackDraft(null, " Smoking ", "pieces", null, List.of(14.0), 5.0, "day");
		assertThat(this.world.service.change("t", "t-2", renamed, World.OWNER).block().repeated()).isFalse();
		assertThat(this.world.service.change("t", "t-2", renamed, World.OWNER).block().repeated()).isTrue();

		TrackVersion latest = this.world.track("t").track().latest();
		assertThat(latest.name()).isEqualTo("Smoking");
		assertThat(latest.from()).isEqualTo(World.at("2026-12-01T12:00"));
		assertThat(latest.own()).containsExactly(14);
		assertThat(latest.max()).isNull();
		assertThat(latest.per()).isNull();
		assertThat(this.world.track("t").track().versions()).extracting(TrackVersion::name)
			.containsExactly("Cigarettes", "Smoking");
	}

	@Test
	void aRepeatedUseSavesNothingNewAndAnIdOfAnotherOneIsRefused() {
		Instant at = this.world.now;
		assertThat(send("c", "u", null, 1000L, at, 2.0, null).block()).isFalse();
		assertThat(send("c", "u", null, 5000L, at, 2.0, null).block()).isTrue();
		refused("id", send("c", "u", null, null, at, 3.0, null));
		refused("id", send("c", "u", null, null, at.minusSeconds(60), 2.0, null));
		refused("id", send("t", "u", null, null, at, null, null));

		assertThat(this.world.uses.records).hasSize(1);
		assertThat(this.world.uses.records.getFirst().madeAt()).isEqualTo(at.minusSeconds(1));
		assertThat(this.world.uses.records.getFirst().author()).isEqualTo(World.OWNER);
	}

	@Test
	void aChangeKeepsWhatItDoesNotNameAndARemovalCanBeRepeated() {
		this.world.use("c", "u", "2026-12-30T12:30", 2.0);
		send("c", "u2", "u", null, null, 3.0, null).block();
		assertThat(this.world.service.uses("c").block()).singleElement().satisfies(use -> {
			assertThat(use.id()).isEqualTo("u2");
			assertThat(use.at()).isEqualTo(World.at("2026-12-30T12:30"));
			assertThat(use.amount()).isEqualTo(3);
		});

		refused("about", send("c", "u3", null, null, null, null, true));
		send("c", "u3", "u2", null, null, null, true).block();
		send("c", "u4", "u", null, null, null, true).block();
		assertThat(this.world.service.uses("c").block()).isEmpty();
		refused("gone", send("c", "u5", "u", null, null, 1.0, null));
		refused("gone", send("c", "u5", "nope", null, null, 1.0, null));
		assertThat(this.world.uses.records).hasSize(4);
	}

	@Test
	void ofTwoChangesTheOneMadeLastCountsWheneverItArrives() {
		this.world.use("c", "u", "2026-12-30T12:30", 2.0);
		this.world.pass(Duration.ofHours(1));
		send("c", "late", "u", 0L, null, 4.0, null).block();
		send("c", "early", "u", 60_000L, null, 3.0, null).block();

		assertThat(this.world.service.uses("c").block()).extracting(Use::amount).containsExactly(4.0);
	}

	@Test
	void withoutAUnitAnAmountIsLeftOut() {
		this.world.use("t", "u", "2026-12-30T12:30", 2.0);
		assertThat(this.world.service.uses("t").block()).extracting(Use::amount).containsOnlyNulls();
		assertThat(send("t", "u", null, null, World.at("2026-12-30T12:30"), 2.0, null).block()).isTrue();
	}

	@Test
	void anEndedTrackTakesUsesUpToItsEndAndStartsAgainWithThem() {
		this.world.use("t", "u", "2026-12-20T12:00", null);
		Instant ended = this.world.now;
		this.world.service.end("t", "t-2", World.OWNER).block();
		this.world.pass(Duration.ofDays(1));

		refused("ended", this.world.service.end("t", "t-3", World.OWNER));
		refused("ended", this.world.service.change("t", "t-3", own(), World.OWNER));
		refused("ended", send("t", "late", null, null, ended.plusSeconds(1), null, null));
		send("t", "waited", null, null, ended.minusSeconds(60), null, null).block();

		assertThat(this.world.service.resume("t", "t-3", World.OWNER).block().repeated()).isFalse();
		assertThat(this.world.service.resume("t", "t-3", World.OWNER).block().repeated()).isTrue();
		refused("active", this.world.service.resume("t", "t-4", World.OWNER));
		send("t", "between", null, null, ended.plusSeconds(1), null, null).block();
		assertThat(this.world.service.uses("t").block()).extracting(Use::id)
			.containsExactly("between", "waited", "u");
	}

	@Test
	void aRemovedTrackIsOnNoListAndItsRecordsStay() {
		this.world.use("t", "u", "2026-12-20T12:00", null);
		this.world.service.remove("t", "t-2", World.OWNER).block();
		this.world.service.remove("t", "t-3", World.OWNER).block();
		this.world.service.remove("unknown", "x-1", World.OWNER).block();

		assertThat(this.world.service.tracks().block().tracks()).extracting(each -> each.track().id())
			.containsExactly("c");
		assertThat(this.world.service.places().block()).extracting(Place::id).containsExactly("c");
		assertThatThrownBy(() -> this.world.service.uses("t").block()).isInstanceOf(DependencyUseCase.Unknown.class);
		refused("gone", send("t", "u2", null, null, this.world.now, null, null));
		refused("gone", this.world.service.resume("t", "t-4", World.OWNER));
		assertThat(this.world.uses.records).hasSize(1);
		assertThat(this.world.versions.records).extracting(TrackVersion::action)
			.containsExactly(Action.version, Action.version, Action.removal);
	}

	@Test
	void todayLearnsTheActiveTracksByTheirPlaceAlone() {
		assertThat(this.world.service.places().block()).containsExactly(new Place("t", 1, false),
				new Place("c", 2, true));

		this.world.service.end("t", "t-2", World.OWNER).block();
		assertThat(this.world.service.places().block()).containsExactly(new Place("c", 1, true));
		assertThat(this.world.service.tracks().block().tracks()).extracting(each -> each.track().id())
			.containsExactly("c", "t");
	}

	@Test
	void withoutAZoneNothingIsReadOrSaved() {
		this.world.zone = null;
		for (Mono<?> call : List.of(this.world.service.tracks(), this.world.service.places(),
				this.world.service.uses("t"), made(own()), this.world.service.remove("t", "t-2", World.OWNER),
				send("t", "u", null, null, this.world.now, null, null))) {
			assertThatThrownBy(call::block).isInstanceOf(NoZone.class);
		}
	}

}
