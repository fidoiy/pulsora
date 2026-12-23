import { isApple } from './install';

/** An iPhone keeps a file only through its share window; everywhere else it is simply saved. */
export async function saveFile(blob: Blob, name: string) {
  const file = new File([blob], name, { type: blob.type });
  if (isApple && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (reason) {
      if ((reason as Error).name === 'AbortError') return false;
      // It took too long and the phone no longer counts it as a press: save it like any browser.
    }
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return true;
}
