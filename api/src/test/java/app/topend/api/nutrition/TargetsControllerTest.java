package app.topend.api.nutrition;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

import app.topend.api.nutrition.adapter.in.web.TargetsController;
import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.DayType;
import app.topend.api.nutrition.domain.targets.GoalPhase;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import app.topend.api.security.ApiPathPrefix;
import app.topend.api.security.SecurityConfig;
import org.junit.jupiter.api.Test;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.WebTestClient;
import reactor.core.publisher.Mono;

@WebFluxTest(TargetsController.class)
@Import({ SecurityConfig.class, ApiPathPrefix.class })
class TargetsControllerTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final LocalDate MONDAY = LocalDate.of(2026, 12, 21);

	static final Instant NOW = Instant.parse("2026-12-21T09:00:00Z");

	static final Profile PROFILE = new Profile("p-1", 180, LocalDate.of(1996, 12, 1), Profile.Sex.male, 80, MONDAY,
			"Europe/London", OWNER_SUB, NOW);

	@Autowired
	WebTestClient client;

	@MockitoBean
	TargetsUseCase targets;

	private WebTestClient owner() {
		return this.client
			.mutateWith(SecurityMockServerConfigurers.mockOidcLogin().idToken(token -> token.subject(OWNER_SUB)))
			.mutateWith(SecurityMockServerConfigurers.csrf());
	}

	@Test
	void profileIsNotFoundBeforeOnboarding() {
		BDDMockito.given(this.targets.profile()).willReturn(Mono.empty());

		owner().get().uri("/api/nutrition/profile").exchange().expectStatus().isNotFound();
	}

	@Test
	void targetsAreNotFoundBeforeOnboarding() {
		BDDMockito.given(this.targets.targets(MONDAY, MONDAY)).willReturn(Mono.error(new TargetsUseCase.NoProfile()));

		owner().get()
			.uri("/api/nutrition/targets?from=2026-12-21&to=2026-12-21")
			.exchange()
			.expectStatus()
			.isNotFound();
	}

	@Test
	void profileIsSavedWithTheOwnerAsAuthorNotTheBody() {
		TargetsUseCase.ProfileInput input = new TargetsUseCase.ProfileInput(180.0, LocalDate.of(1996, 12, 1),
				Profile.Sex.male, 80.0, null, "Europe/London");
		BDDMockito.given(this.targets.saveProfile(input, OWNER_SUB)).willReturn(Mono.just(PROFILE));

		owner().put()
			.uri("/api/nutrition/profile")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("""
					{"heightCm":180,"birthDate":"1996-12-01","sex":"male","weightKg":80,
					 "zone":"Europe/London","author":"someone-else"}""")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.author").isEqualTo(OWNER_SUB)
			.jsonPath("$.weightDate").isEqualTo("2026-12-21")
			.jsonPath("$.zone").isEqualTo("Europe/London")
			.jsonPath("$.sex").isEqualTo("male");
		BDDMockito.then(this.targets).should().saveProfile(input, OWNER_SUB);
	}

	@Test
	void anInvalidProfileIsABadRequest() {
		BDDMockito.given(this.targets.saveProfile(BDDMockito.any(), BDDMockito.eq(OWNER_SUB)))
			.willThrow(new TargetsUseCase.Invalid("heightCm must be 100 to 250"));

		owner().put()
			.uri("/api/nutrition/profile")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("{\"heightCm\":20}")
			.exchange()
			.expectStatus()
			.isBadRequest();
	}

	@Test
	void settingsNameTheFactorsStillAtTheirDefaults() {
		BDDMockito.given(this.targets.settings())
			.willReturn(Mono.just(new TargetsUseCase.Settings(TargetSettings.DEFAULTS, TargetSettings.FACTORS)));

		owner().get()
			.uri("/api/nutrition/settings")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.current.dailyLivingFactor").isEqualTo(1.2)
			.jsonPath("$.current.hard.plannedActivityKcal").isEqualTo(600.0)
			.jsonPath("$.current.week[0]").isEqualTo("hard")
			.jsonPath("$.current.goalPhase").isEqualTo("staySteady")
			.jsonPath("$.defaults.length()").isEqualTo(TargetSettings.FACTORS.size())
			.jsonPath("$.defaults[0]").isEqualTo("dailyLivingFactor");
	}

	@Test
	void settingsAreSavedWithTheOwnerAsAuthor() {
		TargetSettings saved = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(null, null, null, null, null, GoalPhase.loseFat, null, null), "s-1", MONDAY,
				OWNER_SUB, NOW);
		BDDMockito.given(this.targets.saveSettings(BDDMockito.any(), BDDMockito.eq(OWNER_SUB)))
			.willReturn(Mono.just(new TargetsUseCase.Settings(saved, saved.defaults())));

		owner().put()
			.uri("/api/nutrition/settings")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue("""
					{"goalPhase":"loseFat","fastingWindows":[{"startDay":"SUNDAY","startTime":"20:00","hours":36}]}""")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.current.author").isEqualTo(OWNER_SUB)
			.jsonPath("$.current.effectiveFrom").isEqualTo("2026-12-21")
			.jsonPath("$.defaults[?(@ == 'goalPhase')]").doesNotExist();
		BDDMockito.then(this.targets)
			.should()
			.saveSettings(BDDMockito.argThat(change -> change.goalPhase() == GoalPhase.loseFat
					&& change.fastingWindows().get(0).hours() == 36 && change.dailyLivingFactor() == null),
					BDDMockito.eq(OWNER_SUB));
	}

	@Test
	void historyListsEveryVersionWithTimeAndAuthor() {
		TargetSettings first = TargetSettings.DEFAULTS.apply(
				new TargetSettings.Change(1.3, null, null, null, null, null, null, null), "s-1", MONDAY.minusDays(1),
				OWNER_SUB, NOW.minusSeconds(86_400));
		TargetSettings second = first.apply(
				new TargetSettings.Change(1.4, null, null, null, null, null, null, null), "s-2", MONDAY, OWNER_SUB,
				NOW);
		BDDMockito.given(this.targets.settingsHistory()).willReturn(Mono.just(List.of(first, second)));

		owner().get()
			.uri("/api/nutrition/settings/history")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.length()").isEqualTo(2)
			.jsonPath("$[0].savedAt").isEqualTo("2026-12-20T09:00:00Z")
			.jsonPath("$[1].savedAt").isEqualTo("2026-12-21T09:00:00Z")
			.jsonPath("$[1].author").isEqualTo(OWNER_SUB)
			.jsonPath("$[1].dailyLivingFactor").isEqualTo(1.4);
	}

	@Test
	void targetCarriesTheWeightAndItsDate() {
		DayTarget monday = new DayTarget(MONDAY, DayType.hard, DayTarget.DayTypeSource.plan, GoalPhase.staySteady, false,
				2736, 160, 80, 344, 1780, 600, DayTarget.ActivityEnergy.Source.planned, 600, 260, false, 80, MONDAY.minusDays(3), null);
		BDDMockito.given(this.targets.targets(MONDAY, MONDAY)).willReturn(Mono.just(List.of(monday)));

		owner().get()
			.uri("/api/nutrition/targets?from=2026-12-21&to=2026-12-21")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$[0].date").isEqualTo("2026-12-21")
			.jsonPath("$[0].dayType").isEqualTo("hard")
			.jsonPath("$[0].dayTypeSource").isEqualTo("plan")
			.jsonPath("$[0].kcal").isEqualTo(2736)
			.jsonPath("$[0].carbsG").isEqualTo(344)
			.jsonPath("$[0].fast").isEqualTo(false)
			.jsonPath("$[0].activitySource").isEqualTo("planned")
			.jsonPath("$[0].activityKcal").isEqualTo(600)
			.jsonPath("$[0].plannedActivityKcal").isEqualTo(600)
			.jsonPath("$[0].recordedActivityKcal").isEqualTo(260)
			.jsonPath("$[0].dayComplete").isEqualTo(false)
			.jsonPath("$[0].weightKg").isEqualTo(80.0)
			.jsonPath("$[0].weightDate").isEqualTo("2026-12-18");
	}

	@Test
	void aRangeOverAYearIsABadRequest() {
		owner().get()
			.uri("/api/nutrition/targets?from=2026-01-01&to=2027-01-02")
			.exchange()
			.expectStatus()
			.isBadRequest();
	}

	@Test
	void signedOutIsRefused() {
		this.client.get().uri("/api/nutrition/settings").exchange().expectStatus().isUnauthorized();
	}

}
