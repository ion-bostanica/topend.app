package app.topend.api.wearable;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/**
 * The watch's module reads the profile's time zone, hands nutrition the recorded energy of a day and hands its
 * records to export and erase. Goals and planning alone read it (ADR 0024, ADR 0025).
 */
class WearableModuleTest {

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void theDomainIsFreeOfSpringAndMongo() {
		noClasses().that()
			.resideInAPackage("app.topend.api.wearable.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework..", "com.mongodb..", "org.bson..", "reactor..",
					"app.topend.api.wearable.application..", "app.topend.api.wearable.adapter..")
			.check(this.app);
	}

	@Test
	void onlyTheZoneAndTheTrainingAdapterKnowNutrition() {
		noClasses().that()
			.resideInAPackage("app.topend.api.wearable..")
			.and()
			.resideOutsideOfPackages("app.topend.api.wearable.adapter.out.profile..",
					"app.topend.api.wearable.adapter.in.nutrition..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.nutrition..")
			.check(this.app);
	}

	@Test
	void onlyTheAdaptersKnowTheDataModuleAndNothingKnowsCare() {
		noClasses().that()
			.resideInAnyPackage("app.topend.api.wearable.domain..", "app.topend.api.wearable.application..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.data..")
			.check(this.app);
		noClasses().that()
			.resideInAPackage("app.topend.api.wearable..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.care..")
			.check(this.app);
	}

	@Test
	void nothingOfTheWatchReachesAnAiProvider() {
		noClasses().that()
			.resideInAPackage("app.topend.api.wearable..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.ai..", "app.topend.api.nutrition.adapter.out.ai..",
					"org.springframework.ai..", "com.anthropic..", "com.openai..")
			.check(this.app);
	}

	@Test
	void onlyGoalsAndPlanningKnowTheWatch() {
		noClasses().that()
			.resideOutsideOfPackages("app.topend.api.wearable..", "app.topend.api.goals..", "app.topend.api.planning..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.wearable..")
			.check(this.app);
	}

}
