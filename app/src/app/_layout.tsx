import '../core/storage/webPolyfills';
import React, {useEffect} from 'react';
import {Platform, StyleSheet, View} from 'react-native';
import {Stack} from 'expo-router';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {QueryClientProvider} from '@tanstack/react-query';
import '../core/localization/i18n';
import {queryClient} from '../core/api/queryClient';
import {useAuthStore} from '../core/auth/useAuthStore';
import {useAccessibilityStore} from '../core/accessibility/useAccessibilityStore';
import {ReminderRuntime} from '../core/notifications/ReminderRuntime';
import {StepRuntime} from '../features/steps/useStepCounter';
import {VideoCallRuntime} from '../features/calls/VideoCallRuntime';
import {CareUpdatesRuntime} from '../core/notifications/CareUpdatesRuntime';
import {useThemeStore} from '../core/theme/useTheme';
import {WEB_PHONE_MAX_WIDTH} from '../core/theme/layout';

export default function RootLayout() {
  const restore = useAuthStore(state=>state.restore);
  const ready = useAuthStore(state=>state.ready);
  useEffect(()=>{void restore(); void useAccessibilityStore.getState().loadSavedSettings();useThemeStore.getState().load();},[restore]);
  const appTree = <SafeAreaProvider><QueryClientProvider client={queryClient}>
    <Stack screenOptions={{headerShown:false,animation:'none'}} />
    {ready && <ReminderRuntime />}
    {ready && <CareUpdatesRuntime />}
    {ready && <StepRuntime />}
    {ready && <VideoCallRuntime />}
  </QueryClientProvider></SafeAreaProvider>;

  if (Platform.OS === 'web') {
    return (
      <View nativeID="mimamori-web-backdrop" style={styles.webBackdrop}>
        <View nativeID="mimamori-phone-frame" style={styles.phoneFrame}>
          {appTree}
        </View>
      </View>
    );
  }
  return appTree;
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  phoneFrame: {
    flex: 1,
    width: '100%',
    maxWidth: WEB_PHONE_MAX_WIDTH,
    alignSelf: 'center',
    overflow: 'hidden',
  },
});
