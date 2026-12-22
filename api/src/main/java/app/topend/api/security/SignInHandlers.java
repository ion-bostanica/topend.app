package app.topend.api.security;

import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseCookie;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.client.registration.ReactiveClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.server.DefaultServerOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.server.ServerOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.web.server.DefaultServerRedirectStrategy;
import org.springframework.security.web.server.ServerRedirectStrategy;
import org.springframework.security.web.server.WebFilterExchange;
import org.springframework.security.web.server.authentication.RedirectServerAuthenticationSuccessHandler;
import org.springframework.security.web.server.authentication.ServerAuthenticationFailureHandler;
import org.springframework.security.web.server.authentication.ServerAuthenticationSuccessHandler;
import org.springframework.security.web.server.savedrequest.NoOpServerRequestCache;
import org.springframework.web.server.ServerWebExchange;
import org.springframework.web.util.UriComponentsBuilder;
import reactor.core.publisher.Mono;

/**
 * Where the browser goes after Google sign-in, and how the sign-in starts.
 * <ul>
 * <li>success: {@code /}</li>
 * <li>a Google account that is not the owner's: {@code /?signin=refused}, its email in the
 * short-lived {@value #REFUSED_COOKIE} cookie for the refused screen</li>
 * <li>the person cancelled at Google ({@code error=access_denied}): {@code /}</li>
 * <li>anything else, such as a failed code exchange with Google: {@code /?signin=unavailable}</li>
 * </ul>
 * No branch saves a security context, and no log line holds the account's email or {@code sub}.
 */
public class SignInHandlers implements ServerAuthenticationFailureHandler {

	static final String REFUSED_COOKIE = "te_refused";

	static final Duration REFUSED_COOKIE_AGE = Duration.ofSeconds(60);

	static final Duration OWNER_SESSION_IDLE = Duration.ofDays(30);

	static final String PROMPT = "prompt";

	static final String SELECT_ACCOUNT = "select_account";

	private static final Logger log = LoggerFactory.getLogger(SignInHandlers.class);

	private final ServerRedirectStrategy redirects = new DefaultServerRedirectStrategy();

	/**
	 * Redirects to {@code /} and gives the owner's session {@link #OWNER_SESSION_IDLE}; every
	 * other session, such as the one a sign-in start opens, keeps the short
	 * {@code server.reactive.session.timeout}, so anonymous sign-in starts cannot hold the
	 * in-memory session store full for a month.
	 */
	public ServerAuthenticationSuccessHandler successHandler() {
		RedirectServerAuthenticationSuccessHandler redirect = new RedirectServerAuthenticationSuccessHandler("/");
		redirect.setRequestCache(NoOpServerRequestCache.getInstance());
		return (webFilterExchange, authentication) -> webFilterExchange.getExchange()
			.getSession()
			.doOnNext(session -> session.setMaxIdleTime(OWNER_SESSION_IDLE))
			.then(redirect.onAuthenticationSuccess(webFilterExchange, authentication));
	}

	@Override
	public Mono<Void> onAuthenticationFailure(WebFilterExchange webFilterExchange, AuthenticationException exception) {
		ServerWebExchange exchange = webFilterExchange.getExchange();
		if (exception instanceof OwnerOidcUserService.NotOwnerException notOwner) {
			log.info("Sign-in refused: the Google account is not the owner's");
			if (notOwner.email() != null) {
				exchange.getResponse()
					.addCookie(ResponseCookie.from(REFUSED_COOKIE, URLEncoder.encode(notOwner.email(), StandardCharsets.UTF_8))
						.path("/")
						.maxAge(REFUSED_COOKIE_AGE)
						.secure(true)
						.sameSite("Lax")
						.build());
			}
			return this.redirects.sendRedirect(exchange, URI.create("/?signin=refused"));
		}
		String code = (exception instanceof OAuth2AuthenticationException oauth) ? oauth.getError().getErrorCode()
				: exception.getClass().getSimpleName();
		if (OAuth2ErrorCodes.ACCESS_DENIED.equals(code)) {
			log.info("Sign-in cancelled at Google");
			return this.redirects.sendRedirect(exchange, URI.create("/"));
		}
		log.warn("Sign-in unavailable: {}", code);
		return this.redirects.sendRedirect(exchange, URI.create("/?signin=unavailable"));
	}

	/**
	 * Google's authorization request, with {@code prompt=select_account} when the app asks
	 * for another account ({@code /oauth2/authorization/google?prompt=select_account}).
	 */
	public ServerOAuth2AuthorizationRequestResolver authorizationRequestResolver(
			ReactiveClientRegistrationRepository registrations) {
		DefaultServerOAuth2AuthorizationRequestResolver resolver = new DefaultServerOAuth2AuthorizationRequestResolver(
				registrations);
		return new ServerOAuth2AuthorizationRequestResolver() {
			@Override
			public Mono<OAuth2AuthorizationRequest> resolve(ServerWebExchange exchange) {
				return resolver.resolve(exchange).map(request -> withPrompt(exchange, request));
			}

			@Override
			public Mono<OAuth2AuthorizationRequest> resolve(ServerWebExchange exchange, String registrationId) {
				return resolver.resolve(exchange, registrationId).map(request -> withPrompt(exchange, request));
			}
		};
	}

	private static OAuth2AuthorizationRequest withPrompt(ServerWebExchange exchange, OAuth2AuthorizationRequest request) {
		if (!SELECT_ACCOUNT.equals(exchange.getRequest().getQueryParams().getFirst(PROMPT))) {
			return request;
		}
		String uri = UriComponentsBuilder.fromUriString(request.getAuthorizationRequestUri())
			.queryParam(PROMPT, SELECT_ACCOUNT)
			.build(true)
			.toUriString();
		return OAuth2AuthorizationRequest.from(request)
			.additionalParameters(parameters -> parameters.put(PROMPT, SELECT_ACCOUNT))
			.authorizationRequestUri(uri)
			.build();
	}

}
