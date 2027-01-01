package app.topend.api.dependency;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAnyPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** Dependency tracking stands alone: it takes the time zone, and nothing knows it (ADR 0024, R149, R153). */
class DependencyModuleTest {

	private static final String MODULE = "app.topend.api.dependency..";

	private static final JavaClasses APP = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void theDomainIsFreeOfSpringAndMongo() {
		noClasses().that()
			.resideInAPackage("app.topend.api.dependency.domain..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("org.springframework..", "com.mongodb..", "org.bson..", "reactor..",
					"app.topend.api.dependency.application..", "app.topend.api.dependency.adapter..")
			.check(APP);
	}

	@Test
	void noOtherModuleKnowsDependency() {
		noClasses().that()
			.resideOutsideOfPackage(MODULE)
			.should()
			.dependOnClassesThat()
			.resideInAPackage(MODULE)
			.check(APP);
	}

	@Test
	void ofTheFeaturesItKnowsNothingButTheZoneInTheProfile() {
		DescribedPredicate<JavaClass> zone = resideInAnyPackage("app.topend.api.nutrition.application.port.in",
				"app.topend.api.nutrition.domain.targets")
			.and(DescribedPredicate.describe("the profile and its use case",
					known -> known.getSimpleName().equals("TargetsUseCase") || known.getSimpleName().equals("Profile")));
		noClasses().that()
			.resideInAPackage(MODULE)
			.should()
			.dependOnClassesThat(resideInAnyPackage("app.topend.api.nutrition..", "app.topend.api.care..",
					"app.topend.api.wearable..", "app.topend.api.goals..", "app.topend.api.planning..")
				.and(DescribedPredicate.not(zone)))
			.check(APP);
		noClasses().that()
			.resideInAPackage(MODULE)
			.and()
			.resideOutsideOfPackage("app.topend.api.dependency.adapter.out.profile..")
			.should()
			.dependOnClassesThat(resideInAPackage("app.topend.api.nutrition.."))
			.check(APP);
	}

	@Test
	void onlyItsStoresKnowThePortsOfData() {
		noClasses().that()
			.resideInAPackage(MODULE)
			.and()
			.resideOutsideOfPackage("app.topend.api.dependency.adapter.out.mongo..")
			.should()
			.dependOnClassesThat()
			.resideInAPackage("app.topend.api.data..")
			.check(APP);
		noClasses().that()
			.resideInAPackage(MODULE)
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.data.application", "app.topend.api.data.domain..",
					"app.topend.api.data.adapter..")
			.check(APP);
	}

	@Test
	void nothingOfItReachesAnAiProvider() {
		noClasses().that()
			.resideInAPackage(MODULE)
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition.adapter.out.ai..", "org.springframework.ai..",
					"com.anthropic..", "com.openai..")
			.orShould()
			.dependOnClassesThat()
			.haveSimpleName("VisionExtractionPort")
			.check(APP);
	}

}
