package app.topend.api.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.MediaType;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.RouterFunctions;
import org.springframework.web.reactive.function.server.ServerResponse;

/**
 * The public privacy page at {@code /privacy}, linked from Google's consent screen.
 */
@Configuration(proxyBeanMethods = false)
public class PrivacyPage {

	@Bean
	RouterFunction<ServerResponse> privacyRoute() {
		ClassPathResource page = new ClassPathResource("static/privacy.html");
		return RouterFunctions.route()
			.GET("/privacy", request -> ServerResponse.ok().contentType(MediaType.TEXT_HTML).bodyValue(page))
			.build();
	}

}
