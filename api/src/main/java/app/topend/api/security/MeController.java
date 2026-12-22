package app.topend.api.security;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/me}: who is signed in. The app calls it at start-up to choose between
 * the sign-in screen and the shell.
 */
@RestController
public class MeController {

	@GetMapping("/me")
	public Me me(@AuthenticationPrincipal OidcUser user) {
		return new Me(user.getEmail());
	}

	public record Me(String email) {
	}

}
