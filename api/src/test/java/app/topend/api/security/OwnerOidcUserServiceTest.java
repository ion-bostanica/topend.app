package app.topend.api.security;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.core.OAuth2AccessToken;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import reactor.core.publisher.Mono;
import reactor.test.StepVerifier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

class OwnerOidcUserServiceTest {

	static final String OWNER_SUB = "100000000000000000001";

	static final String FOREIGN_SUB = "200000000000000000002";

	static final String OWNER_EMAIL = "owner@example.com";

	private final OwnerOidcUserService service = new OwnerOidcUserService(OWNER_SUB,
			request -> Mono.just(new DefaultOidcUser(List.of(new SimpleGrantedAuthority("OIDC_USER")),
					request.getIdToken())));

	@Test
	void ownersSubIsAdmitted() {
		StepVerifier.create(this.service.loadUser(request(OWNER_SUB)))
			.assertNext(user -> assertThat(user.getSubject()).isEqualTo(OWNER_SUB))
			.verifyComplete();
	}

	@Test
	void foreignSubWithOwnersEmailIsRefused() {
		StepVerifier.create(this.service.loadUser(request(FOREIGN_SUB))).verifyErrorSatisfies(error -> {
			assertThat(error).isInstanceOf(OwnerOidcUserService.NotOwnerException.class);
			assertThat(((OwnerOidcUserService.NotOwnerException) error).email()).isEqualTo(OWNER_EMAIL);
			assertThat(error.getMessage()).doesNotContain(OWNER_EMAIL).doesNotContain(FOREIGN_SUB);
		});
	}

	@Test
	void foreignSubNeverReachesGoogleUserInfo() {
		OwnerOidcUserService guarded = new OwnerOidcUserService(OWNER_SUB,
				request -> Mono.error(new AssertionError("user info fetched for a foreign account")));
		StepVerifier.create(guarded.loadUser(request(FOREIGN_SUB)))
			.expectError(OwnerOidcUserService.NotOwnerException.class)
			.verify();
	}

	@Test
	void emptyOwnerSettingIsRejected() {
		assertThatIllegalStateException().isThrownBy(() -> new OwnerOidcUserService(" ", request -> Mono.empty()))
			.withMessageContaining("topend.owner-sub");
	}

	private static OidcUserRequest request(String sub) {
		ClientRegistration google = CommonOAuth2Provider.GOOGLE.getBuilder("google")
			.clientId("test-client-id.apps.example.com")
			.clientSecret("test-client-secret")
			.build();
		Instant now = Instant.now();
		OAuth2AccessToken accessToken = new OAuth2AccessToken(OAuth2AccessToken.TokenType.BEARER, "access", now,
				now.plusSeconds(60));
		OidcIdToken idToken = new OidcIdToken("id-token", now, now.plusSeconds(60),
				Map.of("sub", sub, "email", OWNER_EMAIL));
		return new OidcUserRequest(google, accessToken, idToken);
	}

}
