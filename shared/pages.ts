/** Pages of the app; without an account they lead to the sign-in. */
export const PRIVATE_PAGES = ['/', '/income', '/expenses', '/stats', '/categories', '/settings', '/account'];

/** Every address that exists. Any other one is answered with 404, so search engines do not take it for a page. A new page has to be added here. */
const PAGES = new Set([...PRIVATE_PAGES, '/admin', '/login', '/register', '/recover', '/privacy']);

export const isPage = (path: string) => PAGES.has(path.replace(/(?<=[^/])\/$/, ''));

const HOST = 'pulsora.uz';
/** The first address of the site and "www" */
const OLD_HOSTS = [`www.${HOST}`, 'pulsora.asrorshef.workers.dev'];

/** Where a page opened at another address of the site belongs, or null when it is at the right one. Any other host, like this computer, is left alone. */
export function rightAddress({ protocol, hostname, pathname, search }: URL): string | null {
  return OLD_HOSTS.includes(hostname) || (hostname === HOST && protocol === 'http:') ? `https://${HOST}${pathname}${search}` : null;
}
