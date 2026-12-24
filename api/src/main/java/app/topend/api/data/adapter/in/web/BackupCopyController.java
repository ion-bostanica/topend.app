package app.topend.api.data.adapter.in.web;

import app.topend.api.data.application.port.in.BackupCopyUseCase;
import app.topend.api.data.domain.BackupCopy;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

/** Whether the backup copy outside the server is late (R107). */
@RestController
public class BackupCopyController {

	private final BackupCopyUseCase copies;

	public BackupCopyController(BackupCopyUseCase copies) {
		this.copies = copies;
	}

	@GetMapping("/data/backup-copy")
	public Mono<BackupCopy> backupCopy() {
		return this.copies.backupCopy();
	}

}
