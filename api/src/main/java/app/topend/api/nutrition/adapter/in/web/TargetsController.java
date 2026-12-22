package app.topend.api.nutrition.adapter.in.web;

import java.time.LocalDate;
import java.util.List;

import app.topend.api.nutrition.application.port.in.TargetsUseCase;
import app.topend.api.nutrition.domain.targets.DayTarget;
import app.topend.api.nutrition.domain.targets.Profile;
import app.topend.api.nutrition.domain.targets.TargetSettings;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import reactor.core.publisher.Mono;

/**
 * Profile, target settings with history, and targets per local date (R26, R80, R84). The
 * author of every version is the signed-in owner, never a field of the body (R7).
 */
@RestController
public class TargetsController {

	static final int MAX_DAYS = 366;

	private final TargetsUseCase targets;

	public TargetsController(TargetsUseCase targets) {
		this.targets = targets;
	}

	@GetMapping("/nutrition/profile")
	public Mono<Profile> profile() {
		return this.targets.profile()
			.switchIfEmpty(Mono.error(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "no profile yet")));
	}

	@PutMapping(value = "/nutrition/profile", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<Profile> saveProfile(@RequestBody TargetsUseCase.ProfileInput input, Authentication owner) {
		return this.targets.saveProfile(input, owner.getName());
	}

	@GetMapping("/nutrition/settings")
	public Mono<TargetsUseCase.Settings> settings() {
		return this.targets.settings();
	}

	@PutMapping(value = "/nutrition/settings", consumes = MediaType.APPLICATION_JSON_VALUE)
	public Mono<TargetsUseCase.Settings> saveSettings(@RequestBody TargetSettings.Change change,
			Authentication owner) {
		return this.targets.saveSettings(change, owner.getName());
	}

	@GetMapping("/nutrition/settings/history")
	public Mono<List<TargetSettings>> settingsHistory() {
		return this.targets.settingsHistory();
	}

	@GetMapping("/nutrition/targets")
	public Mono<List<DayTarget>> targets(@RequestParam LocalDate from, @RequestParam LocalDate to) {
		if (to.isBefore(from) || from.plusDays(MAX_DAYS - 1).isBefore(to)) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "from..to must be 1 to " + MAX_DAYS + " days");
		}
		return this.targets.targets(from, to);
	}

	@ExceptionHandler(TargetsUseCase.NoProfile.class)
	@ResponseStatus(HttpStatus.NOT_FOUND)
	void noProfile() {
	}

	@ExceptionHandler({ TargetsUseCase.Invalid.class, IllegalArgumentException.class })
	@ResponseStatus(HttpStatus.BAD_REQUEST)
	void invalid() {
	}

}
