import * as ImagePicker from 'expo-image-picker';
import { discardPhoto, pickPhoto } from './photo.ts';

const CACHE = 'file:///data/user/0/com.example.recetario/cache/';
const mockDeleted: string[] = [];

jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///data/user/0/com.example.recetario/cache/' } },
  File: jest.fn().mockImplementation((uri: string) => ({
    exists: true,
    delete: () => mockDeleted.push(uri),
  })),
}));

jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

const picker = jest.mocked(ImagePicker);
const asset = (uri: string) =>
  ({ canceled: false, assets: [{ uri, mimeType: 'image/jpeg', fileName: 'IMG_0001.jpg' }] }) as never;

beforeEach(() => {
  mockDeleted.length = 0;
  jest.clearAllMocks();
  picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true } as never);
});

describe('fridge photo on the phone', () => {
  it('CA-09.1: takes the photo with the camera, compressed and without EXIF data', async () => {
    picker.launchCameraAsync.mockResolvedValue(asset(`${CACHE}ImagePicker/a.jpg`));
    await expect(pickPhoto('camera')).resolves.toEqual({
      status: 'picked',
      // El nombre original del fichero no sale del dispositivo.
      photo: { uri: `${CACHE}ImagePicker/a.jpg`, name: 'fridge.jpg', type: 'image/jpeg' },
    });
    expect(picker.launchCameraAsync).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['images'], exif: false, base64: false }),
    );
  });

  it('CA-09.1: also picks it from the gallery, without asking for the camera', async () => {
    picker.launchImageLibraryAsync.mockResolvedValue(asset(`${CACHE}ImagePicker/b.jpg`));
    await expect(pickPhoto('gallery')).resolves.toMatchObject({ status: 'picked' });
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it('CA-09.1: without camera permission, nothing is opened', async () => {
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false } as never);
    await expect(pickPhoto('camera')).resolves.toEqual({ status: 'denied' });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('CA-09.1: closing the camera without a photo sends nothing', async () => {
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null } as never);
    await expect(pickPhoto('camera')).resolves.toEqual({ status: 'canceled' });
  });

  it('CA-09.5: deletes the temporary copy in the cache of the app', () => {
    discardPhoto(`${CACHE}ImagePicker/a.jpg`);
    expect(mockDeleted).toEqual([`${CACHE}ImagePicker/a.jpg`]);
  });

  it('CA-09.5: never deletes a file outside the cache, such as the original in the gallery', () => {
    discardPhoto('content://media/external/images/media/1');
    discardPhoto('file:///storage/emulated/0/DCIM/Camera/IMG_0001.jpg');
    expect(mockDeleted).toEqual([]);
  });
});
