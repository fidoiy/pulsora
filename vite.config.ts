import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { en } from './src/i18n/en';

const SITE = 'https://pulsora.uz';
const { app, auth, site } = en;
// The stars mark the words that stand out in the app; here the text is plain.
const privacy = Object.fromEntries(Object.entries(en.privacy).map(([key, text]) => [key, text.replaceAll('**', '')])) as typeof en.privacy;

const html = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const paragraphs = (...texts: string[]) => texts.map((text) => `<p>${html(text)}</p>`).join('');

/** Told to search engines on the first page. Only what is true: no ratings and no reviews. */
const about = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: app.name,
  url: `${SITE}/`,
  description: site.description,
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Any',
  inLanguage: 'en',
  image: `${SITE}/icon-512.png`,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
};

/** The pages open to everyone. Any other address gets index.html, whose canonical address is the first page. */
const PAGES = [
  {
    file: 'index.html', path: '/', title: app.tagline, description: site.description, data: about,
    text: `<h1>${html(`${app.name}: ${app.tagline.toLowerCase()}`)}</h1>${paragraphs(site.description, site.points)}<p><a href="/register">${html(auth.register)}</a> <a href="/privacy">${html(privacy.title)}</a></p>`,
  },
  { file: 'register.html', path: '/register', title: auth.register, description: site.registerDescription, text: `<h1>${html(auth.register)}</h1>${paragraphs(site.registerDescription)}` },
  {
    file: 'privacy.html', path: '/privacy', title: privacy.title, description: privacy.lead,
    text: `<h1>${html(privacy.title)}</h1>${paragraphs(privacy.updated, privacy.lead)}${([
      [privacy.store, ...privacy.storeList.split('\n'), privacy.storeText], [privacy.use, ...privacy.useList.split('\n')], [privacy.place, privacy.placeText],
      [privacy.remove, privacy.removeText], [privacy.contact, `${privacy.contactText} ${privacy.contactLink}`],
    ] as [string, ...string[]][]).map(([name, ...texts]) => `<h2>${html(name)}</h2>${paragraphs(...texts)}`).join('')}`,
  },
];

/** The app draws itself in the browser. This writes titles, descriptions and the main text into the files, for those who do not run it. */
const publicPages = (): Plugin => ({
  name: 'public-pages',
  apply: 'build',
  writeBundle({ dir }) {
    // The first script holds up the page, so it gets a name of its content and the browser keeps it. The plain one stays for pages opened before.
    const theme = readFileSync(join(dir!, 'theme.js'));
    const themeFile = `/assets/theme-${createHash('sha256').update(theme).digest('hex').slice(0, 8)}.js`;
    writeFileSync(join(dir!, themeFile), theme);
    const built = readFileSync(join(dir!, 'index.html'), 'utf8');
    if (!built.includes('src="/theme.js"')) throw new Error('index.html has lost theme.js');
    const shell = built.replace('src="/theme.js"', `src="${themeFile}"`);
    for (const { file, path, title, description, text, data } of PAGES) {
      const address = SITE + path;
      const head = [
        `<title>${html(`${title} · ${app.name}`)}</title>`,
        `<meta name="description" content="${html(description)}" />`,
        `<link rel="canonical" href="${address}" />`,
        ...Object.entries({ title: `${title} · ${app.name}`, description, url: address, type: 'website', site_name: app.name, image: `${SITE}/icon-512.png` })
          .map(([name, value]) => `<meta property="og:${name}" content="${html(value)}" />`),
        ...(data ? [`<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`] : []),
      ].join('\n    ');
      const page = shell.replace('<!--head-->', () => head).replace('<!--text-->', () => `<noscript>${text}</noscript>`);
      if (!page.includes(head) || !page.includes(text)) throw new Error('index.html has lost its places for the head or the text');
      writeFileSync(join(dir!, file), page);
    }
  },
});

export default defineConfig({ plugins: [react(), publicPages()] });
