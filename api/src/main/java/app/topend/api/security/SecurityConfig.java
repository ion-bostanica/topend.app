package app.topend.api.security;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.reactive.EnableWebFluxSecurity;
import org.springframework.security.config.web.server.SecurityWebFiltersOrder;
import org.springframework.security.config.web.server.ServerHttpSecurity;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcReactiveOAuth2UserService;
import org.springframework.security.oauth2.client.registration.ReactiveClientRegistrationRepository;
import org.springframework.security.web.server.SecurityWebFilterChain;
import org.springframework.security.web.server.authentication.HttpStatusServerEntryPoint;
import org.springframework.security.web.server.authentication.logout.DelegatingServerLogoutHandler;
import org.springframework.security.web.server.authentication.logout.HttpStatusReturningServerLogoutSuccessHandler;
import org.springframework.security.web.server.authentication.logout.SecurityContextServerLogoutHandler;
import org.springframework.security.web.server.authentication.logout.WebSessionServerLogoutHandler;
import org.springframework.security.web.server.authorization.HttpStatusServerAccessDeniedHandler;
import org.springframework.security.web.server.csrf.CookieServerCsrfTokenRepository;
import org.springframework.security.web.server.csrf.CsrfToken;
import org.springframework.security.web.server.csrf.ServerCsrfTokenRequestAttributeHandler;
import org.springframework.security.web.server.savedrequest.NoOpServerRequestCache;
import org.springframework.web.server.WebFilter;
import reactor.core.publisher.Mono;

/**
 * Owner-only access (KTD1, KTD4, KTD5): Google sign-in with a server-side session, every
 * path but the open list needs the owner's session, and a missing or foreign session gets
 * 401, never a redirect.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebFluxSecurity
public class SecurityConfig {

	static final String CONTENT_SECURITY_POLICY = "default-src 'self'; "
			+ "connect-src 'self' https://accounts.google.com; "
			+ "form-action 'self' https://accounts.google.com; frame-ancestors 'none'";

	static final String[] OPEN_PATHS = { "/", "/index.html", "/css/**", "/js/**", "/fonts/**", "/icons/**", "/sw.js",
			"/manifest.webmanifest", "/privacy", "/privacy.html", "/oauth2/**", "/login/**", "/actuator/health" };

	@Bean
	OwnerOidcUserService ownerOidcUserService(@Value("${topend.owner-sub:}") String ownerSub) {
		OidcReactiveOAuth2UserService google = new OidcReactiveOAuth2UserService();
		google.setRetrieveUserInfo(request -> false);
		return new OwnerOidcUserService(ownerSub, google);
	}

	@Bean
	SignInHandlers signInHandlers() {
		return new SignInHandlers();
	}

	@Bean
	SecurityWebFilterChain topendSecurity(ServerHttpSecurity http, OwnerOidcUserService owner,
			SignInHandlers signIn, ReactiveClientRegistrationRepository registrations) {
		return http
			.authorizeExchange(exchanges -> exchanges.pathMatchers(OPEN_PATHS)
				.permitAll()
				.anyExchange()
				.access((authentication, context) -> authentication.map(owner::isOwner)
					.defaultIfEmpty(false)
					.map(AuthorizationDecision::new)))
			.exceptionHandling(exceptions -> exceptions
				.authenticationEntryPoint(new HttpStatusServerEntryPoint(HttpStatus.UNAUTHORIZED))
				.accessDeniedHandler(new HttpStatusServerAccessDeniedHandler(HttpStatus.UNAUTHORIZED)))
			.requestCache(cache -> cache.requestCache(NoOpServerRequestCache.getInstance()))
			.oauth2Login(login -> login.authorizationRequestResolver(signIn.authorizationRequestResolver(registrations))
				.authenticationSuccessHandler(signIn.successHandler())
				.authenticationFailureHandler(signIn))
			.csrf(csrf -> csrf.csrfTokenRepository(CookieServerCsrfTokenRepository.withHttpOnlyFalse())
				.csrfTokenRequestHandler(new ServerCsrfTokenRequestAttributeHandler()))
			.addFilterAfter(csrfCookie(), SecurityWebFiltersOrder.CSRF)
			.logout(logout -> logout.logoutUrl("/logout")
				.logoutHandler(new DelegatingServerLogoutHandler(new SecurityContextServerLogoutHandler(),
						new WebSessionServerLogoutHandler()))
				.logoutSuccessHandler(new HttpStatusReturningServerLogoutSuccessHandler(HttpStatus.NO_CONTENT)))
			.headers(headers -> headers.contentSecurityPolicy(csp -> csp.policyDirectives(CONTENT_SECURITY_POLICY)))
			.httpBasic(ServerHttpSecurity.HttpBasicSpec::disable)
			.formLogin(ServerHttpSecurity.FormLoginSpec::disable)
			.build();
	}

	/**
	 * Writes the {@code XSRF-TOKEN} cookie on every response, so the app can echo it in the
	 * {@code X-XSRF-TOKEN} header of a state-changing call.
	 */
	private static WebFilter csrfCookie() {
		return (exchange, chain) -> {
			Mono<CsrfToken> token = exchange.getAttribute(CsrfToken.class.getName());
			return (token != null) ? token.then(chain.filter(exchange)) : chain.filter(exchange);
		};
	}

}
