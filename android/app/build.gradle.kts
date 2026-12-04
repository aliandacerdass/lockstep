import groovy.json.JsonSlurper

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Default contract addresses come straight from the repo's deployment record, so a redeploy only
// needs a rebuild. All of them can also be changed at runtime on the Settings screen.
@Suppress("UNCHECKED_CAST")
val fuji = JsonSlurper().parse(rootProject.file("../deployments/fuji.json")) as Map<String, Any>
@Suppress("UNCHECKED_CAST")
fun fujiAddress(name: String): String =
    (fuji["contracts"] as List<Map<String, Any>>).first { it["name"] == name }["address"] as String

// Shared secret the relayer expects (RELAY_TOKEN in the repo's gitignored .env); empty = open relayer.
val relayToken: String = rootProject.file("../.env").takeIf { it.exists() }?.readLines()
    ?.firstOrNull { it.startsWith("RELAY_TOKEN=") }?.substringAfter("=")?.trim().orEmpty()

/** "money" (C-Chain: pool) or "device" (the L1, or C-Chain while the L1 is not used). */
@Suppress("UNCHECKED_CAST")
fun chain(key: String): Map<String, Any> = (fuji["chains"] as Map<String, Map<String, Any>>).getValue(key)

android {
    namespace = "com.lockstep"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.lockstep"
        minSdk = 28
        // 34 keeps the classic system-bar layout and Back handling (36 forces edge-to-edge and
        // predictive back, which this view-based kiosk UI does not handle).
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0-demo"

        buildConfigField("String", "DEFAULT_RELAYER_URL", "\"https://lockstep-omega.vercel.app\"")
        buildConfigField("String", "RELAY_TOKEN", "\"$relayToken\"")
        buildConfigField("String", "DEFAULT_DEVICE_RPC_URL", "\"${chain("device")["rpcUrl"]}\"")
        buildConfigField("String", "DEFAULT_MONEY_RPC_URL", "\"${chain("money")["rpcUrl"]}\"")
        buildConfigField("long", "DEFAULT_CHAIN_ID", "${chain("device")["chainId"]}L")
        buildConfigField("String", "DEFAULT_LOCK_REGISTRY", "\"${fujiAddress("LockRegistry")}\"")
        buildConfigField("String", "DEFAULT_HEARTBEAT_HUB", "\"${fujiAddress("HeartbeatHub")}\"")
        buildConfigField("String", "DEFAULT_DEVICE_REGISTRY", "\"${fujiAddress("DeviceRegistry")}\"")
        buildConfigField("String", "DEFAULT_POOL", "\"${fujiAddress("LockstepPool")}\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }
    buildFeatures {
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
}
