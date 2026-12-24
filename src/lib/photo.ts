import { PHOTO_BYTES } from '../../shared/validation';
import { ApiError } from './api';

/** The largest icon is 96 px, on a screen with three dots to a pixel. */
const SIDE = 288;

/** The middle of a picture as a small square JPEG, in base64. It is drawn anew, so the place and the time of the photo do not leave the device. */
export async function squarePhoto(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new ApiError('photo_unreadable', 0);
  const { width, height } = picture;
  const side = Math.min(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIDE;
  const context = canvas.getContext('2d')!;
  // A JPEG has no transparent places: they would turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, SIDE, SIDE);
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, (width - side) / 2, (height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  picture.close();
  for (const quality of [0.85, 0.6, 0.3]) {
    const text = canvas.toDataURL('image/jpeg', quality).split(',')[1] ?? '';
    if (text && text.length * 0.75 <= PHOTO_BYTES) return text;
  }
  throw new ApiError('photo_unreadable', 0);
}
