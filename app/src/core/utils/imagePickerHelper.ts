import * as ImagePicker from 'expo-image-picker';

export interface PickedImagePayload {
  uri: string;
  base64: string;
  mimeType: string;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

/**
 * Picks or captures an image via expo-image-picker and validates base64 size/type.
 * Returns null if the user cancels; throws a user-friendly Error on permission or read failure.
 */
export async function pickImageFromSource(
  source: 'camera' | 'library',
): Promise<PickedImagePayload | null> {
  const perm =
    source === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

  if (!perm.granted) {
    throw new Error(
      source === 'camera'
        ? 'Ứng dụng cần quyền máy ảnh để chụp ảnh.'
        : 'Ứng dụng cần quyền thư viện ảnh để chọn ảnh.',
    );
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    base64: true,
    quality: 0.6,
    allowsEditing: false,
  };

  const result =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  if (!asset.base64) {
    throw new Error('Không đọc được dữ liệu từ ảnh này. Vui lòng chọn ảnh khác.');
  }

  const approxBytes = Math.floor((asset.base64.length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error('Ảnh vượt quá dung lượng tối đa 10MB. Vui lòng chọn ảnh nhẹ hơn.');
  }

  const rawMime = asset.mimeType?.toLowerCase() || 'image/jpeg';
  const normalized = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const mimeType = ALLOWED_MIME_TYPES.has(normalized) ? normalized : 'image/jpeg';

  return { uri: asset.uri, base64: asset.base64, mimeType };
}
