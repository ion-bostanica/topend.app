package app.topend.api.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.userinfo.ReactiveOAuth2UserService;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import reactor.core.publisher.Mono;

/**
 * Admits only the owner's Google account, recognised by the {@code sub} Google issues and
 * never by email or name (R65). A foreign account fails the sign-in before any session is
 * saved (R3).
 */
public class OwnerOidcUserService implements ReactiveOAuth2UserService<OidcUserRequest, OidcUser> {

	static final String NOT_OWNER = "topend_not_owner";

	private final String ownerSub;

	private final ReactiveOAuth2UserService<OidcUserRequest, OidcUser> delegate;

	public OwnerOidcUserService(String ownerSub, ReactiveOAuth2UserService<OidcUserRequest, OidcUser> delegate) {
		if (ownerSub == null || ownerSub.isBlank()) {
			throw new IllegalStateException(
					"topend.owner-sub is empty: set TOPEND_OWNER_SUB to the owner's Google account identifier");
		}
		this.ownerSub = ownerSub.strip();
		this.delegate = delegate;
	}

	@Override
	public Mono<OidcUser> loadUser(OidcUserRequest request) {
		if (!isOwnerSub(request.getIdToken().getSubject())) {
			return Mono.error(new NotOwnerException(request.getIdToken().getEmail()));
		}
		return this.delegate.loadUser(request)
			.flatMap(user -> isOwnerSub(user.getSubject()) ? Mono.just(user)
					: Mono.error(new NotOwnerException(user.getEmail())));
	}

	public boolean isOwner(Authentication authentication) {
		return authentication != null && authentication.isAuthenticated()
				&& authentication.getPrincipal() instanceof OidcUser user && isOwnerSub(user.getSubject());
	}

	private boolean isOwnerSub(String sub) {
		return this.ownerSub.equals(sub);
	}

	/**
	 * The signed-in Google account is not the owner's. Carries the account's email for the
	 * refused screen only; the message never holds the email or the {@code sub}.
	 */
	public static class NotOwnerException extends OAuth2AuthenticationException {

		private final transient String email;

		NotOwnerException(String email) {
			super(new OAuth2Error(NOT_OWNER, "The Google account is not the owner's", null));
			this.email = email;
		}

		public String email() {
			return this.email;
		}

	}

}
