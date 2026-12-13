/**
 * Foto de la nevera en el móvil (CA-09.1, CA-09.5): cámara o galería con `expo-image-picker`.
 * El picker deja una copia comprimida en la caché de la app; esa copia es lo único que se envía
 * al servidor de casa y se borra al terminar el análisis, haya ido bien o mal (D12). Nunca se
 * borra nada fuera de la caché de la app (la foto original de la galería es de la persona).
 */
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import type { DetectImage } from '@recetario/client';

export type PhotoSource = 'camera' | 'gallery';

export type PickResult =
  | { status: 'picked'; photo: Extract<DetectImage, { uri: string }> }
  | { status: 'canceled' }
  | { status: 'denied' };

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // Comprimida, para que quede muy por debajo del tamaño máximo de `vision` (D12).
  quality: 0.7,
  exif: false,
  base64: false,
  allowsEditing: false,
};

export async function pickPhoto(source: PhotoSource): Promise<PickResult> {
  let result: ImagePicker.ImagePickerResult;
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return { status: 'denied' };
      result = await ImagePicker.launchCameraAsync(OPTIONS);
    } else {
      // La galería del sistema no necesita permiso para elegir una foto.
      result = await ImagePicker.launchImageLibraryAsync(OPTIONS);
    }
  } catch {
    return { status: 'denied' };
  }
  const asset = result.canceled ? undefined : result.assets[0];
  if (!asset) return { status: 'canceled' };
  return {
    status: 'picked',
    // Un nombre fijo: el nombre original del fichero no sale del dispositivo.
    photo: { uri: asset.uri, name: 'fridge.jpg', type: asset.mimeType ?? 'image/jpeg' },
  };
}

/** Borra la copia temporal de la foto (CA-09.5). No falla nunca: es limpieza. */
export function discardPhoto(uri: string): void {
  try {
    if (!uri.startsWith(Paths.cache.uri)) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // No hay nada más que hacer desde la app; no se registra la ruta para no dejar rastro.
  }
}
