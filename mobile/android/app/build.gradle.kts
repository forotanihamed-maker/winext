plugins {
    id("com.android.application")
    id("dev.flutter.flutter-gradle-plugin")
}
android {
    namespace = "ir.winext.mobile"
    compileSdk = 36
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    defaultConfig {
        applicationId = "ir.winext.mobile"
        minSdk = 24
        targetSdk = 36
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }
}
flutter { source = "../.." }

// Package the same local-only camera judges used by the web and iPhone clients.
val webRoot = rootProject.projectDir.resolve("../..")
val practiceDist = layout.buildDirectory.dir("generated/practice-web")
val buildPractice by tasks.registering(Exec::class) {
    workingDir(webRoot)
    commandLine("node", "node_modules/vite/bin/vite.js", "build", "--mode", "android-practice",
        "--outDir", practiceDist.get().asFile.absolutePath, "--emptyOutDir")
    inputs.files(fileTree(webRoot.resolve("web/src/pose")), fileTree(webRoot.resolve("web/src/assets/fonts")))
    inputs.files(listOf("practice.html", "vite.config.ts", "package.json", "package-lock.json").map { webRoot.resolve(it) })
    outputs.dir(practiceDist)
}
val practiceAssets = layout.buildDirectory.dir("generated/practice-assets")
val bundlePractice by tasks.registering(Sync::class) {
    dependsOn(buildPractice)
    from(practiceDist) { into("practice") }
    from(webRoot.resolve("web/public/pose")) { into("practice/pose") }
    into(practiceAssets)
}
android.sourceSets["main"].assets.srcDir(practiceAssets.get().asFile)
tasks.named("preBuild") { dependsOn(bundlePractice) }
