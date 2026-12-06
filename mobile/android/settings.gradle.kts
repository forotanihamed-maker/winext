pluginManagement {
    val properties = java.util.Properties()
    file("local.properties").inputStream().use { properties.load(it) }
    val sdk = requireNotNull(properties.getProperty("flutter.sdk")) { "flutter.sdk missing in local.properties" }
    includeBuild("$sdk/packages/flutter_tools/gradle")
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
plugins {
    id("dev.flutter.flutter-plugin-loader") version "1.0.0"
    id("com.android.application") version "9.3.1" apply false
}
rootProject.name = "winext_mobile"
include(":app")
