package app.topend.api.wearable.domain;

import java.time.Instant;

public record SavedActivity(Activity activity, Instant savedAt) {
}
