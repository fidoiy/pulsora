import { canWait } from './copy';
import { ask, errorCode, type Options } from './request';
import * as device from './device';

export { ApiError, errorCode, setCurrencyHandler, setSignedOutHandler } from './request';

/** Longer than this without an answer is no connection, when the device can answer itself. */
const PATIENCE = 8_000;
const isNetwork = (error: unknown) => errorCode(error) === 'network';

/** Asks the server, and the copy on the device when there is no connection (device.ts). */
export async function api<T = void>(path: string, options: Options = {}): Promise<T> {
  const { method = 'GET', body, signal } = options;
  if (!(await device.isKept())) return ask<T>(path, options);

  if (method === 'GET') {
    // The server does not know yet about the changes that wait here.
    const early = device.waiting() ? await device.answer(path) : undefined;
    if (early !== undefined) return early as T;
    try {
      const data = await ask<T>(path, options, device.canAnswer(path) ? PATIENCE : 0);
      device.reached();
      return data;
    } catch (error) {
      const kept = isNetwork(error) ? await device.answer(path) : undefined;
      if (kept === undefined || signal?.aborted) throw error;
      device.lost();
      return kept as T;
    }
  }

  if (canWait(method, path)) {
    const change = { method, path, body: body as Record<string, unknown> | undefined, at: Date.now() };
    if (!device.waiting()) {
      try {
        const data = await ask<T>(path, options, device.hasCopy() ? PATIENCE : 0);
        await device.settle(change);
        return data;
      } catch (error) {
        if (!isNetwork(error) || !device.hasCopy()) throw error;
        device.lost();
      }
    }
    if (await device.keep(change)) return device.resultOf(change) as T;
    return ask<T>(path, options);
  }

  // Everything else needs the server, and comes after the changes made before it.
  if (/^\/(wallets|categories|repeats|me|auth\/logout)/.test(path)) await device.sendFirst();
  const data = await ask<T>(path, options);
  device.outdated();
  return data;
}
