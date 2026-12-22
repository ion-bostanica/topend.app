package app.topend.api.nutrition.application.port.out;

import reactor.core.publisher.Mono;

/** Makes the backups forget erased records: a fresh dump replaces every older archive (R9). */
public interface BackupEraser {

	/** Fails when a replacement could not be requested; asked before anything is erased. */
	Mono<Void> check();

	Mono<Void> replaceBackups();

}
