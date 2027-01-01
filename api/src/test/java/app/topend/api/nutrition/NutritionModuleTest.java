package app.topend.api.nutrition;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import org.junit.jupiter.api.Test;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

/** No weight reaches an AI provider with a meal (R153); for a plan, planning alone reads them (R163). */
class NutritionModuleTest {

	private static final String WEIGHTS = ".*(Weigh|BodyWeight|Profile).*";

	private final JavaClasses app = new ClassFileImporter().withImportOption(new ImportOption.DoNotIncludeTests())
		.importPackages("app.topend.api");

	@Test
	void noAiAdapterKnowsTheWeighIns() {
		noClasses().that()
			.resideInAPackage("app.topend.api.nutrition.adapter.out.ai..")
			.should()
			.dependOnClassesThat()
			.resideInAnyPackage("app.topend.api.nutrition.domain.weight..", "app.topend.api.nutrition.domain.targets..")
			.orShould()
			.dependOnClassesThat()
			.haveNameMatching(WEIGHTS)
			.check(this.app);
	}

	@Test
	void goalsAndPlanningAloneReadTheWeighIns() {
		noClasses().that()
			.resideOutsideOfPackages("app.topend.api.nutrition..", "app.topend.api.goals.adapter.out.nutrition..",
					"app.topend.api.planning.adapter.out.nutrition..")
			.should()
			.dependOnClassesThat()
			.haveSimpleName("WeighInsUseCase")
			.check(this.app);
	}

	@Test
	void nothingOfTheWeighInsKnowsAnAiProvider() {
		classes().that()
			.haveNameMatching("app\\.topend\\.api\\.nutrition\\..*(Weigh|BodyWeight).*")
			.should()
			.onlyDependOnClassesThat()
			.resideOutsideOfPackages("app.topend.api.ai..", "app.topend.api.nutrition.adapter.out.ai..",
					"org.springframework.ai..", "com.anthropic..", "com.openai..")
			.andShould()
			.onlyDependOnClassesThat()
			.doNotHaveSimpleName("VisionExtractionPort")
			.check(this.app);
	}

}
