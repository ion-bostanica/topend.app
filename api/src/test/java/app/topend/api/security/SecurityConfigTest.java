package app.topend.api.security;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Set;

import app.topend.api.nutrition.adapter.in.web.NutritionController;
import app.topend.api.nutrition.application.port.in.ConsumptionUseCase;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.BDDMockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.context.runner.ReactiveWebApplicationContextRunner;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webflux.autoconfigure.WebSessionIdResolverAutoConfiguration;
import org.springframework.boot.webflux.test.autoconfigure.WebFluxTest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest;
import org.springframework.security.oauth2.client.endpoint.ReactiveOAuth2AccessTokenResponseClient;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.InMemoryReactiveClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.ReactiveClientRegistrationRepository;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.OAuth2AuthorizationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.endpoint.OAuth2AccessTokenResponse;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoderFactory;
import org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.reactive.server.EntityExchangeResult;
import org.springframework.test.web.reactive.server.WebTestClient;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.RouterFunctions;
import org.springframework.web.reactive.function.server.ServerResponse;
import org.springframework.web.server.WebSession;
import org.springframework.web.server.session.DefaultWebSessionManager;
import org.springframework.web.server.session.WebSessionManager;
import org.springframework.web.util.UriComponentsBuilder;
import reactor.core.publisher.Mono;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers.csrf;
import static org.springframework.security.test.web.reactive.server.SecurityMockServerConfigurers.mockOidcLogin;

@WebFluxTest(controllers = { MeController.class, NutritionController.class })
@Import({ SecurityConfig.class, PrivacyPage.class, ApiPathPrefix.class, SecurityConfigTest.Fakes.class })
@ImportAutoConfiguration(WebSessionIdResolverAutoConfiguration.class)
@ExtendWith(OutputCaptureExtension.class)
class SecurityConfigTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final String FOREIGN_SUB = "200000000000000000002";

	static final String OWNER_EMAIL = "owner@example.com";

	static final String CONSUMPTION = """
			{"consumedAt":"2026-08-19T12:00:00Z","source":"photo","confirmedBy":"owner",
			 "items":[{"name":"apple","fdcId":1750340,"quantity":182,"unit":"g","liquid":false,
			           "kcal":107,"macros":{"fat":{"totalG":0.3,"saturatedG":0,"monoG":0,"polyG":0},
			           "carbs":{"totalG":27,"sugarsG":21,"fiberG":4.8,"starchG":0},"proteinG":0.4},
			           "micros":[],"confidence":0.95}]}
			""";

	@Autowired
	WebTestClient client;

	@MockitoBean
	ConsumptionUseCase consumptions;

	@MockitoBean
	ReactiveOAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> tokens;

	@Autowired
	WebSessionManager sessions;

	@Test
	void unsignedApiRequestIs401WithoutRedirect() {
		this.client.get()
			.uri("/api/me")
			.accept(MediaType.TEXT_HTML)
			.exchange()
			.expectStatus()
			.isUnauthorized()
			.expectHeader()
			.doesNotExist(HttpHeaders.LOCATION);
	}

	@Test
	void unsignedHealthAndShellAreOpen() {
		this.client.get().uri("/actuator/health").exchange().expectStatus().isOk();
		this.client.get().uri("/").exchange().expectStatus().isOk();
	}

	@Test
	void privacyPageAnswersWithoutASession() {
		String page = this.client.get()
			.uri("/privacy")
			.exchange()
			.expectStatus()
			.isOk()
			.expectHeader()
			.contentTypeCompatibleWith(MediaType.TEXT_HTML)
			.expectBody(String.class)
			.returnResult()
			.getResponseBody();
		assertThat(page).contains("single-owner").contains("openid, email and profile").contains("backed up daily");
	}

	@Test
	void pathsOutsideTheOpenListNeedTheOwner() {
		this.client.get().uri("/actuator/env").exchange().expectStatus().isUnauthorized();
		this.client.get().uri("/actuator/metrics").exchange().expectStatus().isUnauthorized();
		this.client.get().uri("/v3/api-docs").exchange().expectStatus().isUnauthorized();
	}

	@Test
	void ownerSeesTheirEmail() {
		this.client.mutateWith(owner())
			.get()
			.uri("/api/me")
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.email")
			.isEqualTo(OWNER_EMAIL);
	}

	@Test
	void foreignSubWithOwnersEmailIsRefusedEverywhere() {
		WebTestClient foreign = this.client
			.mutateWith(mockOidcLogin().idToken(token -> token.subject(FOREIGN_SUB).claim("email", OWNER_EMAIL)))
			.mutateWith(csrf());
		foreign.get().uri("/api/me").exchange().expectStatus().isUnauthorized();
		foreign.post()
			.uri("/api/nutrition/consumptions")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(CONSUMPTION)
			.exchange()
			.expectStatus()
			.isUnauthorized();
		BDDMockito.then(this.consumptions).shouldHaveNoInteractions();
	}

	@Test
	void bearerIdTokenIsNotASession() {
		this.client.get()
			.uri("/api/me")
			.header(HttpHeaders.AUTHORIZATION, "Bearer eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMDAwMDAwMDAwMDAwMDAwMDAwMDEiLCJhdWQiOiJvdGhlci1hcHAifQ.c2ln")
			.exchange()
			.expectStatus()
			.isUnauthorized();
	}

	@Test
	void writeWithoutCsrfTokenIsRefused() {
		this.client.mutateWith(owner())
			.post()
			.uri("/api/nutrition/consumptions")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(CONSUMPTION)
			.exchange()
			.expectStatus()
			.isForbidden();
		BDDMockito.then(this.consumptions).shouldHaveNoInteractions();
	}

	@Test
	void writeWithCsrfTokenIsCreated() {
		BDDMockito.given(this.consumptions.log(BDDMockito.any()))
			.willAnswer(invocation -> Mono.just(invocation.getArgument(0)));
		this.client.mutateWith(owner())
			.mutateWith(csrf())
			.post()
			.uri("/api/nutrition/consumptions")
			.contentType(MediaType.APPLICATION_JSON)
			.bodyValue(CONSUMPTION)
			.exchange()
			.expectStatus()
			.isCreated();
	}

	@Test
	void everyResponseCarriesTheContentSecurityPolicy() {
		this.client.get()
			.uri("/")
			.exchange()
			.expectHeader()
			.valueEquals("Content-Security-Policy", "default-src 'self'; "
					+ "connect-src 'self' https://accounts.google.com; "
					+ "form-action 'self' https://accounts.google.com; frame-ancestors 'none'");
		this.client.get().uri("/api/me").exchange().expectHeader().exists("Content-Security-Policy");
	}

	@Test
	void anotherAccountAsksGoogleToChoose() {
		assertThat(start("?prompt=select_account").location()).contains("prompt=select_account")
			.startsWith("https://accounts.google.com/");
		assertThat(start("").location()).doesNotContain("prompt=");
	}

	@Test
	void ownerSignsInKeepsA30DaySessionAndSignsOut() {
		Started started = start("");
		willIssueIdToken(OWNER_SUB, started.nonce());

		EntityExchangeResult<Void> callback = callback(started, "code=c")
			.expectStatus()
			.isFound()
			.expectHeader()
			.location("/")
			.expectBody()
			.isEmpty();
		ResponseCookie session = callback.getResponseCookies().getFirst("SESSION");
		assertThat(session).isNotNull();
		assertThat(session.getMaxAge().toDays()).isEqualTo(30);
		assertThat(session.isHttpOnly()).isTrue();
		assertThat(session.isSecure()).isTrue();
		assertThat(session.getSameSite()).isEqualToIgnoringCase("Lax");

		EntityExchangeResult<byte[]> me = this.client.get()
			.uri("/api/me")
			.cookie("SESSION", session.getValue())
			.exchange()
			.expectStatus()
			.isOk()
			.expectBody()
			.jsonPath("$.email")
			.isEqualTo(OWNER_EMAIL)
			.returnResult();
		String xsrf = me.getResponseCookies().getFirst("XSRF-TOKEN").getValue();

		this.client.post()
			.uri("/logout")
			.cookie("SESSION", session.getValue())
			.cookie("XSRF-TOKEN", xsrf)
			.header("X-XSRF-TOKEN", xsrf)
			.exchange()
			.expectStatus()
			.isNoContent()
			.expectHeader()
			.doesNotExist(HttpHeaders.LOCATION);

		this.client.get()
			.uri("/api/me")
			.cookie("SESSION", session.getValue())
			.exchange()
			.expectStatus()
			.isUnauthorized();
	}

	@Test
	void onlyTheOwnersSessionLivesThirtyDays() {
		Started started = start("");
		assertThat(idleTime(started.session())).isEqualTo(Duration.ofMinutes(10));

		willIssueIdToken(OWNER_SUB, started.nonce());
		String owner = callback(started, "code=c").expectStatus()
			.isFound()
			.expectBody()
			.isEmpty()
			.getResponseCookies()
			.getFirst("SESSION")
			.getValue();
		assertThat(idleTime(owner)).isEqualTo(Duration.ofDays(30));
	}

	@Test
	void foreignAccountIsRefusedWithoutSessionOrLoggedIdentity(CapturedOutput output) {
		Started started = start("");
		willIssueIdToken(FOREIGN_SUB, started.nonce());

		EntityExchangeResult<Void> callback = callback(started, "code=c").expectStatus()
			.isFound()
			.expectHeader()
			.location("/?signin=refused")
			.expectBody()
			.isEmpty();
		ResponseCookie refused = callback.getResponseCookies().getFirst(SignInHandlers.REFUSED_COOKIE);
		assertThat(refused).isNotNull();
		assertThat(URLDecoder.decode(refused.getValue(), StandardCharsets.UTF_8)).isEqualTo(OWNER_EMAIL);
		assertThat(refused.getMaxAge().toSeconds()).isEqualTo(60);
		assertThat(refused.isHttpOnly()).isFalse();
		assertThat(callback.getResponseHeaders().getLocation().toString()).doesNotContain("example.com");

		assertNoSession(started);
		assertThat(output.getAll()).contains("Sign-in refused")
			.doesNotContain(OWNER_EMAIL)
			.doesNotContain(FOREIGN_SUB);
	}

	@Test
	void cancelledAtGoogleReturnsHome(CapturedOutput output) {
		Started started = start("");
		callback(started, "error=access_denied").expectStatus().isFound().expectHeader().location("/");
		assertNoSession(started);
	}

	@Test
	void failedCodeExchangeSaysSignInIsUnavailable(CapturedOutput output) {
		Started started = start("");
		BDDMockito.given(this.tokens.getTokenResponse(BDDMockito.any()))
			.willReturn(Mono.error(new OAuth2AuthorizationException(new OAuth2Error("invalid_token_response"))));

		callback(started, "code=c").expectStatus().isFound().expectHeader().location("/?signin=unavailable");
		assertNoSession(started);
		assertThat(output.getAll()).contains("Sign-in unavailable");
	}

	@Test
	void serviceRefusesToStartWithoutAnOwner() {
		new ReactiveWebApplicationContextRunner().withUserConfiguration(SecurityConfig.class)
			.withBean(ReactiveClientRegistrationRepository.class,
					() -> new InMemoryReactiveClientRegistrationRepository(google()))
			.withPropertyValues("topend.owner-sub=")
			.run(context -> {
				assertThat(context).hasFailed();
				assertThat(context.getStartupFailure()).rootCause().hasMessageContaining("topend.owner-sub");
			});
	}

	private Started start(String query) {
		EntityExchangeResult<Void> result = this.client.get()
			.uri("/oauth2/authorization/google" + query)
			.exchange()
			.expectStatus()
			.isFound()
			.expectBody()
			.isEmpty();
		URI location = result.getResponseHeaders().getLocation();
		Map<String, String> params = UriComponentsBuilder.fromUri(location).build().getQueryParams().toSingleValueMap();
		return new Started(result.getResponseCookies().getFirst("SESSION").getValue(), decode(params.get("state")),
				decode(params.get("nonce")), location.toString());
	}

	private WebTestClient.ResponseSpec callback(Started started, String query) {
		return this.client.get()
			.uri("/login/oauth2/code/google?" + query + "&state={state}", started.state())
			.cookie("SESSION", started.session())
			.exchange();
	}

	private Duration idleTime(String sessionId) {
		WebSession session = ((DefaultWebSessionManager) this.sessions).getSessionStore()
			.retrieveSession(sessionId)
			.block();
		assertThat(session).isNotNull();
		return session.getMaxIdleTime();
	}

	private void assertNoSession(Started started) {
		this.client.get()
			.uri("/api/me")
			.cookie("SESSION", started.session())
			.exchange()
			.expectStatus()
			.isUnauthorized();
	}

	private void willIssueIdToken(String sub, String nonce) {
		BDDMockito.given(this.tokens.getTokenResponse(BDDMockito.any()))
			.willReturn(Mono.just(OAuth2AccessTokenResponse.withToken("access")
				.tokenType(OAuth2AccessToken.TokenType.BEARER)
				.expiresIn(3600)
				.scopes(Set.of("openid"))
				.additionalParameters(Map.of("id_token", sub + "|" + nonce))
				.build()));
	}

	private static SecurityMockServerConfigurers.OidcLoginMutator owner() {
		return mockOidcLogin().idToken(token -> token.subject(OWNER_SUB).claim("email", OWNER_EMAIL));
	}

	private static String decode(String value) {
		return (value != null) ? URLDecoder.decode(value, StandardCharsets.UTF_8) : null;
	}

	static ClientRegistration google() {
		return CommonOAuth2Provider.GOOGLE.getBuilder("google")
			.clientId("test-client-id.apps.example.com")
			.clientSecret("test-client-secret")
			.build();
	}

	record Started(String session, String state, String nonce, String location) {
	}

	@TestConfiguration(proxyBeanMethods = false)
	static class Fakes {

		@Bean
		ReactiveJwtDecoderFactory<ClientRegistration> idTokenDecoders() {
			return registration -> token -> {
				String[] parts = token.split("\\|", 2);
				Instant now = Instant.now();
				return Mono.just(Jwt.withTokenValue(token)
					.header("alg", "RS256")
					.issuer("https://accounts.google.com")
					.audience(Set.of(registration.getClientId()))
					.subject(parts[0])
					.claim("email", OWNER_EMAIL)
					.claim("nonce", parts[1])
					.issuedAt(now)
					.expiresAt(now.plusSeconds(3600))
					.build());
			};
		}

		@Bean
		RouterFunction<ServerResponse> shellAndHealth() {
			return RouterFunctions.route()
				.GET("/", request -> ServerResponse.ok().contentType(MediaType.TEXT_HTML).bodyValue("<!doctype html>"))
				.GET("/actuator/health",
						request -> ServerResponse.ok().contentType(MediaType.APPLICATION_JSON).bodyValue("{\"status\":\"UP\"}"))
				.build();
		}

	}

}
