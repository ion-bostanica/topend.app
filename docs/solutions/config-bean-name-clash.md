# Postmortem: config-bean-name-clash

## Symptom

CI `./mvnw -B verify` on the privacy-page branch (#18): `ApiApplicationTests.contextLoads`
and every `StaticShellTest` case failed with `Failed to load ApplicationContext`, caused by
`BeanDefinitionOverrideException: Invalid bean definition with name 'privacyPage'`.
`SecurityConfigTest`, which exercises `/privacy` directly, was green.

## Root cause

`PrivacyPage` is a `@Configuration` class. Component scanning names it `privacyPage`, and its
`@Bean` method was also called `privacyPage()`. Spring Boot does not allow bean definitions to
override each other, so the full application context refused to start.

`SecurityConfigTest` brings the class in with `@Import`, which registers it under its fully
qualified class name, so the slice test never saw the clash. Only full-context tests did.

## Fix

Renamed the `@Bean` method to `privacyRoute()`. Added
`StaticShellTest.privacyPageIsServedWithoutASession`, which loads the full scanned context
and checks that `/privacy` answers 200 with the page.

Rule: never give a `@Bean` method the decapitalised name of a scanned class. When a feature
lives in a new `@Configuration`, test it in a full `@SpringBootTest` as well as the slice
test that imports it.

Enforced by: api/src/test/java/app/topend/api/StaticShellTest.java
