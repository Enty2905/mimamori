import React, {useEffect} from 'react';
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
export default function RootLayout() {
  const restore = useAuthStore(state=>state.restore);
  const ready = useAuthStore(state=>state.ready);
  useEffect(()=>{void restore(); void useAccessibilityStore.getState().loadSavedSettings();useThemeStore.getState().load();},[restore]);
  return <SafeAreaProvider><QueryClientProvider client={queryClient}>
    <Stack screenOptions={{headerShown:false,animation:'none'}} />
    {ready && <ReminderRuntime />}
    {ready && <CareUpdatesRuntime />}
    {ready && <StepRuntime />}
    {ready && <VideoCallRuntime />}
  </QueryClientProvider></SafeAreaProvider>;
}
