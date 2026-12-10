// Real Engagement Assessment — bounded, in-memory text extraction with citable locators.
// Server-side only (imported by the engagement server module and tests). Nothing here fetches
// a URL, opens a nested archive, or runs content from a file.
import { strFromU8, unzipSync } from "fflate";

export const LIMITS = {
  fileBytes: 8 * 1024 * 1024,
  zipBytes: 12 * 1024 * 1024,
  zipEntries: 40,
  zipEntryBytes: 8 * 1024 * 1024,
  zipTotalBytes: 30 * 1024 * 1024,
  zipRatio: 100,
  zipListed: 2000,
  officeXmlBytes: 25 * 1024 * 1024,
  pdfPages: 150,
  evidenceChars: 250_000,
  pastedChars: 200_000,
  segmentChars: 1200,
  mergeChars: 400,
  transcriptMergeChars: 120,
} as const;

export type Segment = { n: number; locator: string; text: string };
export type ExtractionStatus = "extracted" | "needs_text" | "unsupported" | "error" | "container";
export type Extracted = { format: string; status: ExtractionStatus; note: string; segments: Segment[]; truncated: boolean };
export type ArchiveChild = { path: string; bytes: Uint8Array; extracted: Extracted };
export type ExtractedFile = Extracted & { children?: ArchiveChild[] };

type Unit = { group: string; mark: string; text: string };

export function cleanText(raw: string) {
  return raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
}

function splitLong(text: string, max: number): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const cut = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "), window.lastIndexOf("\n"));
    const at = cut > max * 0.4 ? cut + 1 : max;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Merge small neighbouring units and split long ones into citable passages. */
export function pack(units: Unit[], maxChars: number = LIMITS.evidenceChars, mergeChars: number = LIMITS.mergeChars): { segments: Segment[]; truncated: boolean } {
  const segments: Segment[] = [];
  let total = 0, truncated = false;
  let cur: { group: string; first: string; last: string; text: string } | null = null;
  const flush = () => {
    if (!cur) return;
    const range = cur.first === cur.last ? cur.first : `${cur.first}–${cur.last}`;
    segments.push({ n: segments.length + 1, locator: [cur.group, range].filter(Boolean).join(", "), text: cur.text });
    cur = null;
  };
  outer: for (const u of units) {
    for (const piece of splitLong(u.text.trim(), LIMITS.segmentChars)) {
      if (!piece) continue;
      if (total + piece.length > maxChars) { truncated = true; break outer; }
      total += piece.length;
      if (cur && cur.group === u.group && cur.text.length + piece.length + 1 <= mergeChars) {
        cur.text += `\n${piece}`; cur.last = u.mark;
      } else { flush(); cur = { group: u.group, first: u.mark, last: u.mark, text: piece }; }
    }
  }
  flush();
  return { segments, truncated };
}

const STAMP = String.raw`(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?`;
const CUE = new RegExp(String.raw`^(${STAMP})\s*-->\s*${STAMP}`);
const LINE_STAMP = new RegExp(String.raw`^\s*[\[(]?(${STAMP})[\])]?(?=\s|$|[-–:])\s*[-–:]?\s*(.*)$`);
const BARE_STAMP = /^\s*\d{1,2}:\d{2}:\d{2}\s*$/;
const PAGE_MARK = /^<PARSED TEXT FOR PAGE:\s*(\d+)\s*\/\s*\d+>\s*([\s\S]*)$/;
const shortStamp = (s: string) => s.replace(/[.,]\d{1,3}$/, "");

/** Plain text → passages. Timestamped transcripts (VTT, SRT, "[00:12:03] …") cite by time; other text by paragraph. */
export function segmentText(raw: string, maxChars: number = LIMITS.evidenceChars) {
  const text = cleanText(raw);
  const lines = text.split("\n");
  const stamped = lines.filter((l) => CUE.test(l.trim()) || (LINE_STAMP.test(l) && /\d:\d{2}/.test(l.slice(0, 16)))).length;
  // Meeting-recorder exports mark time on a line of its own every few minutes ("00:05:00").
  const bare = lines.filter((l) => BARE_STAMP.test(l)).length;
  if (bare >= 2 || (stamped >= 2 && stamped >= lines.filter((l) => l.trim()).length / 8)) {
    const units: Unit[] = [];
    let mark = "start", page = "", buf: string[] = [];
    const push = () => { const t = buf.join("\n").trim(); if (t) units.push({ group: page, mark, text: t }); buf = []; };
    for (const line of lines) {
      const t = line.trim();
      const pm = PAGE_MARK.exec(t);
      if (pm) { push(); page = `p. ${pm[1]}`; if (pm[2]!.trim()) buf.push(pm[2]!.trim()); continue; }
      const cue = CUE.exec(t);
      if (cue) { push(); mark = shortStamp(cue[1]!); continue; }
      if (/^\d+$/.test(t) || t === "WEBVTT") continue; // SRT counters / VTT header
      const ls = LINE_STAMP.exec(line);
      if (ls && /\d:\d{2}/.test(line.slice(0, 16))) { push(); mark = shortStamp(ls[1]!); if (ls[2]) buf.push(ls[2]); continue; }
      if (t) buf.push(t);
    }
    push();
    return { ...pack(units, maxChars, LIMITS.transcriptMergeChars), transcript: true };
  }
  // Text exported from a PDF keeps its page markers; cite those pages rather than losing them.
  const units: Unit[] = [];
  let group = "", n = 0;
  for (const p of text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean)) {
    const page = PAGE_MARK.exec(p);
    if (page) { group = `p. ${page[1]}`; n = 0; if (!page[2]!.trim()) continue; }
    units.push({ group, mark: `¶${++n}`, text: page ? page[2]!.trim() : p });
  }
  return { ...pack(units, maxChars), transcript: false };
}

// ── ZIP containers (archives, DOCX, PPTX) ─────────────────────────────────────────────────

type ZipEntry = { name: string; size: number; originalSize: number };
export class EvidenceFileError extends Error {}

/** Read the central directory only; nothing is decompressed. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const entries: ZipEntry[] = [];
  try {
    unzipSync(bytes, { filter: (f) => {
      entries.push({ name: f.name, size: f.size, originalSize: f.originalSize });
      if (entries.length > LIMITS.zipListed) throw new EvidenceFileError("This archive lists too many entries to open safely.");
      return false;
    } });
  } catch (e) {
    if (e instanceof EvidenceFileError) throw e;
    throw new EvidenceFileError("This file could not be opened. It may be damaged, encrypted or not a real archive.");
  }
  return entries;
}

function readZip(bytes: Uint8Array, wanted: Map<string, number>) {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes, { filter: (f) => wanted.has(f.name) && f.originalSize === wanted.get(f.name) }); }
  catch { throw new EvidenceFileError("This file could not be opened. It may be damaged or encrypted."); }
  for (const [name, data] of Object.entries(files)) if (data.length > (wanted.get(name) ?? 0)) throw new EvidenceFileError("An entry was larger than it declared.");
  return files;
}

const decodeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => {
  const k = e.toLowerCase();
  if (k === "amp") return "&"; if (k === "lt") return "<"; if (k === "gt") return ">"; if (k === "quot") return '"'; if (k === "apos") return "'";
  const code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "";
});

function officeXml(bytes: Uint8Array, entries: ZipEntry[], names: string[]) {
  const wanted = new Map<string, number>();
  let total = 0;
  for (const n of names) {
    const e = entries.find((x) => x.name === n);
    if (!e) continue;
    total += e.originalSize;
    if (total > LIMITS.officeXmlBytes) throw new EvidenceFileError("This document's text is too large to read safely. Paste the relevant text instead.");
    wanted.set(n, e.originalSize);
  }
  const files = readZip(bytes, wanted);
  return (name: string) => (files[name] ? strFromU8(files[name]!) : null);
}

export function extractDocx(bytes: Uint8Array, entries = listZip(bytes)) {
  const xml = officeXml(bytes, entries, ["word/document.xml"])("word/document.xml");
  if (!xml) throw new EvidenceFileError("This Word file has no readable document body.");
  const units: Unit[] = [];
  let n = 0;
  for (const p of xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)) {
    let t = "";
    for (const m of p[1]!.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g)) t += m[1] !== undefined ? decodeXml(m[1]) : m[0].startsWith("<w:tab") ? "\t" : "\n";
    if (t.trim()) units.push({ group: "", mark: `¶${++n}`, text: cleanText(t) });
  }
  return pack(units);
}

const relTargets = (xml: string | null) => {
  const map = new Map<string, { target: string; type: string }>();
  for (const m of (xml ?? "").matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[1]!)?.[1], target = /\bTarget="([^"]+)"/.exec(m[1]!)?.[1], type = /\bType="([^"]+)"/.exec(m[1]!)?.[1] ?? "";
    if (id && target) map.set(id, { target, type });
  }
  return map;
};
const resolvePath = (base: string, target: string) => {
  const parts = target.startsWith("/") ? [] : base.split("/").slice(0, -1);
  for (const seg of target.split("/")) { if (seg === "..") parts.pop(); else if (seg && seg !== ".") parts.push(seg); }
  return parts.join("/");
};
const slideText = (xml: string) => Array.from(xml.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g))
  .map((p) => Array.from(p[1]!.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)).map((m) => decodeXml(m[1]!)).join(""))
  .filter((t) => t.trim()).join("\n");

export function extractPptx(bytes: Uint8Array, entries = listZip(bytes)) {
  const meta = officeXml(bytes, entries, ["ppt/presentation.xml", "ppt/_rels/presentation.xml.rels"]);
  const rels = relTargets(meta("ppt/_rels/presentation.xml.rels"));
  let order = Array.from((meta("ppt/presentation.xml") ?? "").matchAll(/<p:sldId\b[^>]*\br:id="([^"]+)"/g))
    .map((m) => rels.get(m[1]!)?.target).filter((t): t is string => !!t).map((t) => resolvePath("ppt/presentation.xml", t));
  const present = new Set(entries.map((e) => e.name));
  order = order.filter((p) => present.has(p));
  if (!order.length) order = entries.map((e) => e.name).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(/\d+/.exec(a.slice(16))![0]) - Number(/\d+/.exec(b.slice(16))![0]));
  if (!order.length) throw new EvidenceFileError("This PowerPoint file has no readable slides.");
  if (order.length > 300) throw new EvidenceFileError("This deck has more than 300 slides. Paste the relevant text instead.");
  const relPaths = order.map((p) => p.replace(/slides\/(slide\d+\.xml)$/, "slides/_rels/$1.rels"));
  const slideRels = officeXml(bytes, entries, relPaths);
  const notes = order.map((p, i) => {
    const hit = Array.from(relTargets(slideRels(relPaths[i]!)).values()).find((r) => r.type.endsWith("/notesSlide"));
    const path = hit ? resolvePath(p, hit.target) : null;
    return path && present.has(path) ? path : null;
  });
  const read = officeXml(bytes, entries, [...order, ...notes.filter((n): n is string => !!n)]);
  const units: Unit[] = [];
  order.forEach((p, i) => {
    const body = slideText(read(p) ?? "");
    if (body) units.push({ group: `slide ${i + 1}`, mark: "", text: cleanText(body) });
    const note = notes[i] ? slideText(read(notes[i]!) ?? "").replace(/^\d+\s*$/gm, "").trim() : "";
    if (note) units.push({ group: `slide ${i + 1} speaker notes`, mark: "", text: cleanText(note) });
  });
  return pack(units);
}

export async function extractPdf(bytes: Uint8Array): Promise<Extracted> {
  const head = strFromU8(bytes.subarray(0, 8), true);
  if (!head.startsWith("%PDF-")) return fail("pdf", "This is not a complete PDF file.");
  const { extractText, getDocumentProxy } = await import("unpdf");
  let doc: Awaited<ReturnType<typeof getDocumentProxy>>;
  try { doc = await getDocumentProxy(new Uint8Array(bytes)); }
  catch { return fail("pdf", "This PDF could not be opened. It may be password-protected or damaged. Paste the relevant text instead."); }
  try {
    if (doc.numPages > LIMITS.pdfPages) return fail("pdf", `This PDF has ${doc.numPages} pages; the limit is ${LIMITS.pdfPages}. Split it or paste the relevant text.`);
    const { text } = await extractText(doc, { mergePages: false });
    const pages = Array.isArray(text) ? text : [text];
    const units: Unit[] = pages.map((t, i) => ({ group: `page ${i + 1}`, mark: "", text: cleanText(String(t ?? "")) })).filter((u) => u.text.trim());
    const packed = pack(units);
    const chars = packed.segments.reduce((a, s) => a + s.text.length, 0);
    if (chars < 40) return { format: "pdf", status: "needs_text", note: "No readable text was found. This looks like a scan or an image-only PDF, which is not read automatically. Add the relevant text below.", segments: [], truncated: false };
    return { format: "pdf", status: "extracted", note: `${pages.length} page${pages.length === 1 ? "" : "s"} read.`, ...packed };
  } catch { return fail("pdf", "The text in this PDF could not be read. Paste the relevant text instead."); }
  finally { await doc.destroy(); }
}

const fail = (format: string, note: string, status: ExtractionStatus = "error"): Extracted => ({ format, status, note, segments: [], truncated: false });
const ext = (name: string) => name.split(".").at(-1)?.toLowerCase() ?? "";
const starts = (b: Uint8Array, ...sig: number[]) => sig.every((v, i) => b[i] === v);
const TEXT_EXT = new Set(["txt", "md", "markdown", "vtt", "srt", "csv", "log", "text"]);
export const MIME: Record<string, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", png: "image/png", jpeg: "image/jpeg", webp: "image/webp", text: "text/plain; charset=utf-8" };

export function unsafeEntryName(name: string) {
  return !name || name.length > 300 || name.startsWith("/") || /^[a-zA-Z]:/.test(name) || name.includes("\\") || /[\u0000-\u001f]/.test(name) || name.split("/").includes("..");
}
const ignoredEntry = (name: string) => name.endsWith("/") || name.startsWith("__MACOSX/") || name.split("/").some((p) => p.startsWith("."));

/** Validate the whole archive against every bound BEFORE decompressing any entry. */
export function planArchive(entries: ZipEntry[]) {
  const files = entries.filter((e) => !ignoredEntry(e.name));
  for (const e of entries) if (unsafeEntryName(e.name)) throw new EvidenceFileError("This archive contains an unsafe file path, so none of it was opened.");
  if (!files.length) throw new EvidenceFileError("This archive is empty.");
  if (files.length > LIMITS.zipEntries) throw new EvidenceFileError(`This archive has ${files.length} files; the limit is ${LIMITS.zipEntries}. Upload the relevant files separately.`);
  let total = 0;
  for (const e of files) {
    if (e.originalSize > LIMITS.zipEntryBytes) throw new EvidenceFileError(`"${e.name}" is larger than ${LIMITS.zipEntryBytes / 1048576} MB once unpacked, so the archive was not opened.`);
    if (e.originalSize > 1048576 && e.originalSize / Math.max(1, e.size) > LIMITS.zipRatio) throw new EvidenceFileError("This archive expands suspiciously far when unpacked, so it was not opened.");
    total += e.originalSize;
    if (total > LIMITS.zipTotalBytes) throw new EvidenceFileError(`This archive is larger than ${LIMITS.zipTotalBytes / 1048576} MB once unpacked, so it was not opened.`);
  }
  return files;
}

/** Extract one uploaded file. `nested` stops archives inside archives from being opened. */
export async function extractEvidence(name: string, bytes: Uint8Array, nested = false): Promise<ExtractedFile> {
  if (!bytes.length) return fail("unknown", "This file is empty.");
  if (bytes.length > (nested ? LIMITS.zipEntryBytes : LIMITS.zipBytes)) return fail("unknown", "This file is too large.");
  const e = ext(name);
  try {
    if (starts(bytes, 0x25, 0x50, 0x44, 0x46)) return bytes.length > LIMITS.fileBytes ? fail("pdf", "This PDF is larger than 8 MB.") : await extractPdf(bytes);
    if (starts(bytes, 0x89, 0x50, 0x4e, 0x47) || starts(bytes, 0xff, 0xd8, 0xff) || (starts(bytes, 0x52, 0x49, 0x46, 0x46) && strFromU8(bytes.subarray(8, 12), true) === "WEBP")) {
      if (bytes.length > LIMITS.fileBytes) return fail("image", "This image is larger than 8 MB.");
      const format = bytes[0] === 0x89 ? "png" : bytes[0] === 0xff ? "jpeg" : "webp";
      return { format, status: "needs_text", note: "Images are kept so you can view them, but they are not read automatically. Add the relevant text or a short description below if this should count as evidence.", segments: [], truncated: false };
    }
    if (starts(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return fail("legacy-office", "Older Word and PowerPoint files (.doc, .ppt) can't be read. Save as .docx, .pptx or PDF, or paste the text.", "unsupported");
    if (starts(bytes, 0x50, 0x4b)) {
      const entries = listZip(bytes);
      const names = new Set(entries.map((x) => x.name));
      if (names.has("word/document.xml")) { const p = extractDocx(bytes, entries); return p.segments.length ? { format: "docx", status: "extracted", note: "Word document read by paragraph.", ...p } : { format: "docx", status: "needs_text", note: "No readable text was found in this document. Add the relevant text below.", ...p }; }
      if (names.has("ppt/presentation.xml")) { const p = extractPptx(bytes, entries); return p.segments.length ? { format: "pptx", status: "extracted", note: "Slides and speaker notes read by slide.", ...p } : { format: "pptx", status: "needs_text", note: "No readable text was found on these slides (they may be images). Add the relevant text below.", ...p }; }
      if (names.has("xl/workbook.xml")) return fail("xlsx", "Spreadsheets can't be read. Export the relevant sheet as PDF or paste the text.", "unsupported");
      if (nested) return fail("zip", "An archive inside an archive is not opened. Upload it separately.", "unsupported");
      const files = planArchive(entries);
      const unpacked = readZip(bytes, new Map(files.map((f) => [f.name, f.originalSize])));
      const children: ArchiveChild[] = [];
      for (const f of files) {
        const data = unpacked[f.name];
        children.push({ path: f.name, bytes: data ?? new Uint8Array(), extracted: data ? await extractEvidence(f.name, data, true) : fail("unknown", "This entry could not be unpacked.") });
      }
      return { format: "zip", status: "container", note: `Archive opened: ${files.length} file${files.length === 1 ? "" : "s"}.`, segments: [], truncated: false, children };
    }
    if (TEXT_EXT.has(e)) {
      let text: string;
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return fail("text", "This text file is not valid UTF-8. Paste the text instead."); }
      if (text.includes("\u0000")) return fail("text", "This does not look like a text file.");
      const s = segmentText(text);
      if (!s.segments.length) return fail("text", "This file has no text.");
      return { format: "text", status: "extracted", note: s.transcript ? "Transcript read by timestamp." : "Text read by paragraph.", segments: s.segments, truncated: s.truncated };
    }
  } catch (err) {
    return fail(e || "unknown", err instanceof EvidenceFileError ? err.message : "This file could not be read. Paste the relevant text instead.");
  }
  return fail(e || "unknown", "This file type isn't supported. Supported: PDF, Word (.docx), PowerPoint (.pptx), text and transcript files, PNG/JPEG/WebP images, and ZIP archives of those. You can paste the relevant text instead.", "unsupported");
}
