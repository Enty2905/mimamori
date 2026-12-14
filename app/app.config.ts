import type { ConfigContext, ExpoConfig } from "expo/config";
import { existsSync } from "node:fs";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Mimamori AI",
  slug: "mimamori",
  version: "0.1.0",
  orientation: "portrait",
  platforms: ["android", "ios"],
  scheme: "mimamori",
  userInterfaceStyle: "light",
  icon: "./assets/images/icon.png",
  locales: {
    vi: { ios: {
      NSLocationWhenInUseUsageDescription: "Chia sẻ vị trí một lần với gia đình khi cụ chọn gửi vị trí SOS.",
      NSMotionUsageDescription: "Mimamori dùng cảm biến chuyển động để đếm bước khi cụ đi bộ.",
      NSMicrophoneUsageDescription: "Mimamori dùng mic để điểm danh hoặc ghi lời nhắn cho gia đình.",
      NSSpeechRecognitionUsageDescription: "Mimamori chuyển lời nói thành câu trả lời để cụ kiểm tra trước khi gửi.",
    } },
    ja: { ios: {
      NSLocationWhenInUseUsageDescription: "SOSで共有を選択した場合のみ現在地を一度家族に送ります。",
      NSMotionUsageDescription: "Mimamoriは、歩数を数えるために端末のモーションセンサーを使用します。",
      NSMicrophoneUsageDescription: "体調記録や家族への音声メッセージにマイクを使用します。",
      NSSpeechRecognitionUsageDescription: "話した内容を確認できるように、音声を回答に変換します。",
    } },
  },
  ios: {
    bundleIdentifier: "com.mimamori.app",
    infoPlist: { CFBundleAllowMixedLocalizations: true },
    icon: "./assets/expo.icon",
    supportsTablet: true,
    googleServicesFile: existsSync("./GoogleService-Info.plist")
      ? "./GoogleService-Info.plist"
      : undefined,
  },
  android: {
    package: "com.mimamori.app",
    allowBackup: false,
    googleServicesFile: existsSync("./google-services.json")
      ? "./google-services.json"
      : undefined,
    permissions: [
      "POST_NOTIFICATIONS",
      "SCHEDULE_EXACT_ALARM",
      "RECEIVE_BOOT_COMPLETED",
      "ACTIVITY_RECOGNITION",
    ],
    adaptiveIcon: {
      backgroundColor: "#F8F5EF",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    "./plugins/with-short-cmake-paths.cjs",
    "expo-router",
    ["expo-location", {locationWhenInUsePermission: "Share your current position once with linked family when you choose to send it with SOS."}],
    "expo-dev-client",
    ["expo-speech-recognition", {
      microphonePermission: "Mimamori uses the microphone when you record a check-in or a family voice message.",
      speechRecognitionPermission: "Mimamori turns your spoken check-in into answers for you to review.",
    }],
    "expo-asset",
    "expo-font",
    "expo-secure-store",
    "expo-sqlite",
    "expo-status-bar",
    ["expo-sensors", {
      motionPermission: "Mimamori uses motion data to count your steps while you walk.",
    }],
    ["expo-build-properties", {
      ios: { useFrameworks: "static" },
      android: { usesCleartextTraffic: process.env.MIMAMORI_LOCAL_BUILD === '1' },
    }],
    [
      "expo-notifications",
      {
        defaultChannel: "medication",
        enableBackgroundRemoteNotifications: true,
      },
    ],
    "@react-native-firebase/app",
    "@react-native-firebase/messaging",
    "@react-native-firebase/crashlytics",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#F8F5EF",
        image: "./assets/images/splash-icon.png",
        imageWidth: 120,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});
