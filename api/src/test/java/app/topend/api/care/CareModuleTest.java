package app.topend.api.care;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** Care reads one value of nutrition, the profile's time zone, in one adapter (ADR 0018). */
class CareModuleTest {

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void theDomainIsFreeOfSpringAndMongo() {
		noClasses().that()
			.resideInAPackage("app.topend.api.care.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework..", "com.mongodb..", "org.bson..", "reactor..",
					"app.topend.api.care.application..", "app.topend.api.care.adapter..")
			.check(this.app);
	}

	@Test
	void onlyTheProfileAdapterKnowsNutrition() {
		noClasses().that()
			.resideInAPackage("app.topend.api.care..")
			.and()
			.resideOutsideOfPackage("app.topend.api.care.adapter.out.profile..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.nutrition..")
			.check(this.app);
	}

	@Test
	void nothingOfCareReachesAnAiProvider() {
		noClasses().that()
			.resideInAPackage("app.topend.api.care..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition.adapter.out.ai..", "org.springframework.ai..",
					"com.anthropic..", "com.openai..")
			.orShould()
			.dependOnClassesThat()
			.haveSimpleName("VisionExtractionPort")
			.check(this.app);
	}

	/** What the owner takes never reaches a plan the AI writes (ADR 0025). */
	@Test
	void nutritionDataAndPlanningDoNotKnowCare() {
		noClasses().that()
			.resideInAnyPackage("app.topend.api.nutrition..", "app.topend.api.data..", "app.topend.api.planning..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.care..")
			.check(this.app);
	}

}
