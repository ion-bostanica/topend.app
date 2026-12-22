package app.topend.api.nutrition.application.port.out;

import reactor.core.publisher.Mono;

/** Keeps a reduced JPEG of each meal photo, never the original (R86). */
public interface PhotoStore {

	/** Reduces the photo and stores it; answers the new photo id. */
	Mono<String> save(byte[] photo);

	Mono<byte[]> find(String id);

}
