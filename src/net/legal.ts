import type { Lang } from '../i18n/lang';
import { sha256 } from './sha256';

// Alpha 1.8.4 — the documents of PRIME ID. The texts are static pages of the site (public/legal/…,
// opened directly at https://primetimeshowdown.online/legal/<ru|en>/<doc>.html and read inside the
// game); which ones must be ticked, and their versions, come from the server (/api/prime/config).

export const LEGAL_DOCS = ['terms', 'privacy', 'consent', 'parents'] as const;
export type LegalDocId = (typeof LEGAL_DOCS)[number];

export interface LegalProof {
  version: number;
  lang: Lang;
  sha256: string;
}

export interface LegalSubmission {
  accept: Record<string, number>;
  lang: Lang;
  privacy?: number;
  proofs?: Partial<Record<'consent' | 'privacy', LegalProof>>;
}

export function requiresLegalProof(doc: LegalDocId, version: number): boolean {
  return (doc === 'consent' && version >= 4) || (doc === 'privacy' && version >= 7);
}

export function isLegalDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}

/** Published revisions stay available while the server and legacy page URLs are switched in order. */
export function legalVersionPath(lang: Lang, doc: LegalDocId, version: number): string {
  return legalPath(lang, doc).replace(/\.html$/, `-v${version}.html`);
}

/** The query separates normal browser caches. A service worker can ignore it, so verify the bytes too. */
export async function fetchLegalText(url: string, proof: LegalProof): Promise<string | null> {
  if (!isLegalDigest(proof.sha256)) return null;
  const response = await fetch(`${url}?v=${proof.version}&sha256=${proof.sha256}`, {
    cache: 'no-store', credentials: 'omit', redirect: 'error',
  });
  if (!response.ok) return null;
  const bytes = await response.arrayBuffer();
  // A strict UTF-8 decode that preserves the BOM round-trips the original bytes in sha256().
  const html = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  return sha256(html) === proof.sha256 ? html : null;
}

export const CONTACT_EMAIL = 'primetimeshowdown.official@gmail.com';

/** The page of a document, relative to the game (the same folder on GitHub Pages and in `npm run dev`). */
export const legalPath = (lang: 'ru' | 'en', doc: LegalDocId) => `legal/${lang}/${doc}.html`;

export const LEGAL_TITLE: Record<LegalDocId, { ru: string; en: string }> = {
  terms: { ru: 'Пользовательское соглашение', en: 'Terms of Use' },
  privacy: { ru: 'Политика конфиденциальности', en: 'Privacy Policy' },
  consent: { ru: 'Согласие на обработку персональных данных', en: 'Consent to Personal Data Processing' },
  parents: { ru: 'Информация для родителей', en: "Parents' Information" },
};
