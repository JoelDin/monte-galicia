import type { RefcatResult } from '../domain/types';

/** Weights and letters of the control characters defined by the Dirección General del Catastro. */
const WEIGHTS = [13, 15, 12, 5, 4, 17, 9, 21, 3, 7, 1];
const CONTROL_LETTERS = 'MQWERTYUIOPASDFGHJKLBZX';
/** Ñ sits between N and O in the official alphabet. */
const ALPHABET = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';

/** Rustic: province(2) municipality(3) section letter, polygon(3) parcel(5). */
const RUSTIC = /^(\d{2})(\d{3})([A-Z])(\d{3})(\d{5})$/;

export interface RusticRef {
  province: string;
  municipality: string;
  section: string;
  polygon: string;
  parcel: string;
}

function charValue(c: string): number {
  if (c >= '0' && c <= '9') return Number(c);
  return ALPHABET.indexOf(c) + 1;
}

function controlLetter(eleven: string): string {
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += charValue(eleven[i]!) * WEIGHTS[i]!;
  return CONTROL_LETTERS[sum % 23]!;
}

/** The two control characters for the first 18 characters of a full reference. */
export function controlCharacters(ref18: string): string {
  const unit = ref18.slice(14, 18);
  return controlLetter(ref18.slice(0, 7) + unit) + controlLetter(ref18.slice(7, 14) + unit);
}

export function splitRusticRef(ref14: string): RusticRef | null {
  const m = RUSTIC.exec(ref14);
  if (!m) return null;
  return { province: m[1]!, municipality: m[2]!, section: m[3]!, polygon: m[4]!, parcel: m[5]! };
}

export function parseRefcat(input: string): RefcatResult {
  const ref = input
    .normalize('NFC')
    .replace(/[\s.\-–—_/·\u200b\ufeff]+/g, '')
    .toUpperCase();
  if (ref === '') return { ok: false, code: 'empty', input };
  if (!/^[0-9A-ZÑ]+$/.test(ref)) return { ok: false, code: 'characters', input };
  if (ref.length !== 14 && ref.length !== 20) return { ok: false, code: 'length', input };

  const ref14 = ref.slice(0, 14);
  const rustic = RUSTIC.test(ref14);
  // Urban references mix digits and letters; anything else is some other text the user pasted.
  if (!rustic && !(/\d/.test(ref14) && /[A-ZÑ]/.test(ref14))) return { ok: false, code: 'format', input };
  if (ref.length === 14) return { ok: true, ref14, ref20: null, rustic, input };
  if (!/^\d{4}[A-Z]{2}$/.test(ref.slice(14))) return { ok: false, code: 'format', input };
  if (controlCharacters(ref.slice(0, 18)) !== ref.slice(18)) return { ok: false, code: 'control', input };
  return { ok: true, ref14, ref20: ref, rustic, input };
}

/** Spaces may separate references ("REF1 REF2") or groups inside one ("27025A 041 00006 0000 JY"). */
function splitLine(line: string): string[] {
  const out: string[] = [];
  let pending = '';
  for (const word of line.split(/\s+/).filter(Boolean)) {
    const r = parseRefcat(pending);
    const complete = r.ok && (r.ref20 !== null || !/^\d{1,4}[A-Z]{0,2}$/i.test(word));
    const tooLong = (pending + word).replace(/[^0-9A-Za-zÑñ]/g, '').length > 20;
    if (pending && (complete || tooLong)) {
      out.push(pending);
      pending = word;
    } else pending += word;
  }
  if (pending) out.push(pending);
  return out;
}

export function parseRefcatList(text: string): RefcatResult[] {
  const seen = new Set<string>();
  const out: RefcatResult[] = [];
  for (const piece of text.split(/[\n\r,;]+/).flatMap(splitLine)) {
    const r = parseRefcat(piece);
    if (!r.ok && r.code === 'empty') continue;
    const key = r.ok ? r.ref14 : `!${r.input}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
  }
  return out;
}

/**
 * Plots a mistyped full reference may refer to: one character too many, or two neighbours swapped, such that the
 * control letters become right. Those letters let through one wrong reference in some hundreds, so a single result
 * is still a guess until something else confirms it.
 */
export function repairRefcat(input: string): string[] {
  const ref = input
    .normalize('NFC')
    .replace(/[\s.\-–—_/·]+/g, '')
    .toUpperCase();
  let variants: string[] = [];
  if (ref.length === 21) variants = [...ref].map((_, i) => ref.slice(0, i) + ref.slice(i + 1));
  if (ref.length === 20) {
    variants = [...ref.slice(1)].map((c, i) => ref.slice(0, i) + c + ref[i]! + ref.slice(i + 2));
  }
  const plots = variants.flatMap((v) => {
    const r = parseRefcat(v);
    return r.ok && r.ref20 !== null ? [r.ref14] : [];
  });
  return [...new Set(plots)];
}

/**
 * Vigo has its own Catastro office: references of Vigo, Baiona, Gondomar and Nigrán start with 54, but the services
 * that search by province, SIGPAC included, only know Pontevedra (36).
 */
export const realProvince = (code: string): string => (code === '54' ? '36' : code);
