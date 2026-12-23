// What a still's file says about its own light (PLAN R-61): bit depth, colour
// space or ICC profile, an HDR transfer or a gain map, beside the picture
// facts the structure read measures.
//
// Why: a render that clips at white and a camera file that holds highlights
// above it can decode to the same 8-bit pixels, and a drawn-or-photographed
// judgement made from those pixels alone cannot tell them apart. The file can:
// ten bits, a wide-gamut profile, a PQ or HLG transfer or a gain map are what
// a camera or a graded master writes, and their absence is what most renders
// and screenshots look like. Absence proves nothing on its own (a photograph
// saved for the web loses all of it too), so the line states what is there
// and draws one conclusion only, that nothing is held above white.
//
// Two sources: ffmpeg's description of the stream (pixel format, transfer,
// primaries), and the file's own bytes for what ffmpeg does not print (the
// profile's name, a gain map). No decoder of its own, and nothing but node.

import zlib from 'node:zlib';

/** An ICC profile's description: the text of its `desc` tag, version 2 (ASCII) or 4 (UTF-16). */
export function iccName(icc) {
  if (!icc || icc.length < 132) return null;
  const n = icc.readUInt32BE(128);
  for (let i = 0; i < Math.min(n, 100) && 144 + 12 * i <= icc.length; i++) {
    const o = 132 + 12 * i;
    if (icc.toString('latin1', o, o + 4) !== 'desc') continue;
    const at = icc.readUInt32BE(o + 4), type = icc.toString('latin1', at, at + 4);
    if (type === 'desc' && at + 12 <= icc.length) return icc.toString('latin1', at + 12, at + 12 + Math.max(0, icc.readUInt32BE(at + 8) - 1)).trim() || null;
    if (type === 'mluc' && at + 28 <= icc.length) {
      const len = icc.readUInt32BE(at + 20), off = at + icc.readUInt32BE(at + 24);
      let s = '';
      for (let p = off; p + 1 < Math.min(icc.length, off + len); p += 2) s += String.fromCharCode(icc.readUInt16BE(p));
      return s.replace(/\0/g, '').trim() || null;
    }
  }
  return null;
}

/** A PNG's colour chunks: { bits, icc, srgb, cicp: [primaries, transfer] }. */
function pngFacts(b) {
  const o = { bits: b[24] };
  for (let p = 8; p + 12 <= b.length;) {
    const len = b.readUInt32BE(p), type = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IDAT' || type === 'IEND') break;
    if (type === 'sRGB') o.srgb = true;
    if (type === 'cICP') o.cicp = [d[0], d[1]];
    if (type === 'iCCP') { try { o.icc = zlib.inflateSync(d.subarray(d.indexOf(0) + 2)); } catch { /* a broken profile is no profile */ } }
    p += 12 + len;
  }
  return o;
}

/** A JPEG's: its precision, the ICC profile joined from its APP2 parts, and whether a gain map is named. */
function jpegFacts(b) {
  const o = {}, parts = [];
  for (let p = 2; p + 4 <= b.length && b[p] === 0xff;) {
    const m = b[p + 1];
    if (m === 0xff) { p++; continue; }
    if (m === 0xda) break;
    const len = b.readUInt16BE(p + 2), d = b.subarray(p + 4, p + 2 + len);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) o.bits = d[0];
    if (m === 0xe2 && d.toString('latin1', 0, 11) === 'ICC_PROFILE') parts[d[12]] = d.subarray(14);
    // Ultra HDR and ISO 21496-1 files say so in the first image's own
    // segments; the map itself is a second picture after the first.
    if ((m === 0xe1 || m === 0xe2) && /hdrgm:|HDRGainMap|urn:iso:std:iso:ts:21496/.test(d.toString('latin1'))) o.gainMap = true;
    p += 2 + len;
  }
  if (parts.length) o.icc = Buffer.concat(parts.filter(Boolean));
  return o;
}

/**
 * A still's container facts from its bytes and ffmpeg's `-i` text:
 * { bits, space, profile, transfer, hdr, gainMap, wide }. What neither says is
 * null: an untagged file is untagged, not sRGB.
 */
export function containerFacts(bytes, probeText = '') {
  const b = bytes ?? Buffer.alloc(0), png = b.length > 33 && b.readUInt32BE(0) === 0x89504e47, jpg = b.length > 4 && b[0] === 0xff && b[1] === 0xd8;
  const own = png ? pngFacts(b) : jpg ? jpegFacts(b) : {};
  if (!png && !jpg && /urn:iso:std:iso:ts:21496|hdrgainmap/i.test(b.toString('latin1', 0, Math.min(b.length, 1 << 16)))) own.gainMap = true;
  const video = /Video: ([^\n]*)/.exec(probeText)?.[1] ?? '', fmt = /,\s*((?:yuv|yuvj|rgb|rgba|bgr|bgra|gbr|gbra|gray|ya|p0|nv|pal|argb|abgr)[a-z0-9]*)/.exec(video)?.[1] ?? null;
  // rgb48 and rgba64 name all their channels' bits together.
  const deep = fmt && (/(?:rgb|bgr)48|(?:rgba|bgra)64/.test(fmt) ? 16 : /(?:p|gray|ya)(9|10|12|14|16)(?:le|be)?$/.exec(fmt)?.[1] ?? /^p0(10|12|16)/.exec(fmt)?.[1] ?? 8);
  const cp = own.cicp, transfer = /smpte2084/.test(video) || cp?.[1] === 16 ? 'PQ' : /arib-std-b67/.test(video) || cp?.[1] === 18 ? 'HLG' : null;
  const profile = iccName(own.icc), prim = cp?.[0] === 9 || /bt2020/.test(video) ? 'BT.2020' : cp?.[0] === 12 || /smpte432/.test(video) ? 'Display P3' : null;
  const space = prim ?? (profile ? null : own.srgb || /iec61966-2-1/.test(video) ? 'sRGB' : null);
  return { bits: own.bits ?? (deep ? Number(deep) : null), space, profile, transfer, hdr: !!(transfer || own.gainMap), gainMap: !!own.gainMap,
    wide: !!prim || /P3|2020|Adobe RGB|ProPhoto|Rec\.? ?2100|Wide/i.test(profile ?? '') };
}

/** The container's line, with what follows from it and the tones together (`tone` from the structure read). */
export function containerLine(c, tone = null) {
  if (!c) return null;
  const parts = [c.bits ? `${c.bits} bits a channel` : 'bit depth not said', c.profile ? `ICC profile "${c.profile}"` : c.space ?? 'no colour space named', c.transfer ? `HDR (${c.transfer})` : null, c.gainMap ? 'an HDR gain map' : null].filter(Boolean);
  const flat = !c.hdr && c.bits != null && c.bits <= 8;
  return `- **file**: ${parts.join(', ')}${flat ? `; nothing is held above white${tone?.top === 'hard' ? ', and the picture clips hard against it' : ''}` : ''}`;
}
