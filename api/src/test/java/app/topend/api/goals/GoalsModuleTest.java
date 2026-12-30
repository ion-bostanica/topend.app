package app.topend.api.goals;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** Goals read the other features, each in an adapter, and none of them knows goals (ADR 0024). */
class GoalsModuleTest {

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void theDomainIsFreeOfSpringAndMongo() {
		noClasses().that()
			.resideInAPackage("app.topend.api.goals.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework..", "com.mongodb..", "org.bson..", "reactor..",
					"app.topend.api.goals.application..", "app.topend.api.goals.adapter..")
			.check(this.app);
	}

	@Test
	void onlyAnOutgoingAdapterKnowsAnotherFeature() {
		noClasses().that()
			.resideInAPackage("app.topend.api.goals..")
			.and()
			.resideOutsideOfPackage("app.topend.api.goals.adapter.out..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition..", "app.topend.api.care..", "app.topend.api.wearable..",
					"app.topend.api.data..")
			.check(this.app);
	}

	@Test
	void ofDataItUsesThePortsAlone() {
		noClasses().that()
			.resideInAPackage("app.topend.api.goals..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.data.application", "app.topend.api.data.domain..",
					"app.topend.api.data.adapter..")
			.check(this.app);
	}

	@Test
	void nothingOfGoalsReachesAnAiProvider() {
		noClasses().that()
			.resideInAPackage("app.topend.api.goals..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition.adapter.out.ai..", "org.springframework.ai..",
					"com.anthropic..", "com.openai..")
			.orShould()
			.dependOnClassesThat()
			.haveSimpleName("VisionExtractionPort")
			.check(this.app);
	}

	@Test
	void noOtherModuleKnowsGoals() {
		noClasses().that()
			.resideOutsideOfPackage("app.topend.api.goals..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.goals..")
			.check(this.app);
	}

}
