// Android adapter of the GI tokens: a Jetpack Compose binding over the GENERATED Kotlin sources
// (packages/tokens/dist/native/android, produced by `npm run build`), validated on a local emulator.
// Free toolchain only: Temurin 21, Gradle (Apache-2.0), Android SDK and emulator. See scripts/native/android.mjs.
pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "gi-android"
include(":gi-compose")
