# Build context: api/. Fully-qualified image names: podman on the VM has no default registry.
FROM docker.io/library/eclipse-temurin:26-jdk AS build
WORKDIR /app
COPY .mvn .mvn
COPY mvnw pom.xml ./
COPY src src
# Tests are not run in the image build (the context test needs MongoDB).
RUN ./mvnw -q -B -DskipTests package

FROM docker.io/library/eclipse-temurin:26-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
USER nobody
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
