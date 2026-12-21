plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.zeroultra.bitscrush"
    compileSdk = 35

    defaultConfig {
        applicationId = "io.zeroultra.bitscrush"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "2.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    androidResources {
        // Keep WASM uncompressed inside the APK for fast WebViewAssetLoader streaming
        noCompress += listOf("wasm")
    }
}

val syncWebAssets by tasks.registering(Copy::class) {
    val webDir = rootProject.file("../../web")
    onlyIf { webDir.exists() }
    from(webDir) {
        include(
            "bits_crush.html",
            "bits_crush.js",
            "bits_crush_gl.js",
            "bits_crush.css",
            "bits_crush.wasm",
            "hub_economy.js",
            "assets/bits_crush_logo.svg"
        )
    }
    into(file("src/main/assets"))
}

tasks.named("preBuild") {
    dependsOn(syncWebAssets)
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
