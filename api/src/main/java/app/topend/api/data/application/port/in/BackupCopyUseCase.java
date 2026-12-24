package app.topend.api.data.application.port.in;

import app.topend.api.data.domain.BackupCopy;
import reactor.core.publisher.Mono;

/** Tells the owner whether backups still leave the server (R107). */
public interface BackupCopyUseCase {

	Mono<BackupCopy> backupCopy();

}
