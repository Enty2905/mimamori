import { Platform, useWindowDimensions } from 'react-native';

export const WEB_PHONE_MAX_WIDTH = 430;

/**
 * On desktop browsers, the app renders inside a phone-sized shell so responsive
 * width calculations match a mobile screen while remaining full-width on native.
 */
export function useAppWidth(): number {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' ? Math.min(width, WEB_PHONE_MAX_WIDTH) : width;
}
