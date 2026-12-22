package app.topend.api.security;

import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.method.HandlerTypePredicate;
import org.springframework.web.reactive.config.PathMatchConfigurer;
import org.springframework.web.reactive.config.WebFluxConfigurer;

/**
 * Serves every TopEnd REST controller under {@code /api}, so controllers keep their own
 * paths and the security rules need one prefix only.
 */
@Component
public class ApiPathPrefix implements WebFluxConfigurer {

	public static final String PREFIX = "/api";

	@Override
	public void configurePathMatching(PathMatchConfigurer configurer) {
		configurer.addPathPrefix(PREFIX, HandlerTypePredicate.forBasePackage("app.topend.api")
			.and(HandlerTypePredicate.forAnnotation(RestController.class)));
	}

}
