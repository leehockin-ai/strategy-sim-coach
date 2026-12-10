import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { extractEvidence, LIMITS, listZip, planArchive, segmentText, unsafeEntryName } from "./engagement-extract";

const docx = (paras: string[]) => zipSync({ "word/document.xml": strToU8(`<w:document><w:body>${paras.map((p) => `<w:p><w:pPr><w:jc/></w:pPr><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`), "[Content_Types].xml": strToU8("<Types/>") });
const pptx = () => zipSync({
  "ppt/presentation.xml": strToU8(`<p:presentation><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>`),
  "ppt/_rels/presentation.xml.rels": strToU8(`<Relationships><Relationship Id="rId1" Type="x/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="x/slide" Target="slides/slide2.xml"/></Relationships>`),
  "ppt/slides/slide1.xml": strToU8(`<p:sld><a:p><a:r><a:t>Shown second: lapsed members &amp; renewals are the focus of this deck</a:t></a:r></a:p></p:sld>`),
  "ppt/slides/slide2.xml": strToU8(`<p:sld><a:p><a:r><a:t>Shown first: the board agreed to interview ten lapsed members before pricing</a:t></a:r></a:p></p:sld>`),
  "ppt/slides/_rels/slide2.xml.rels": strToU8(`<Relationships><Relationship Id="rId9" Type="http://x/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>`),
  "ppt/notesSlides/notesSlide1.xml": strToU8(`<p:notes><a:p><a:r><a:t>Coach asked who had actually spoken to a lapsed member before this slide</a:t></a:r></a:p></p:notes>`),
});

describe("citable locators", () => {
  it("cites timestamped transcripts by time, not paragraph", () => {
    const s = segmentText("[00:02:10] Coach: What do we actually know about who stopped renewing and why they left?\n[00:03:05] Priya: Mostly it is our own read, nobody has asked the members who left us.\n".repeat(1) + "[00:19:05] Coach: " + "Let me rewrite that for you. ".repeat(30));
    expect(s.transcript).toBe(true);
    expect(s.segments[0]!.locator).toBe("00:02:10");
    expect(s.segments[1]!.locator).toBe("00:03:05");
    expect(s.segments.at(-1)!.locator).toBe("00:19:05");
  });
  it("reads WebVTT cues by start time", () => {
    const s = segmentText("WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\nWho exactly is the customer here?\n\n2\n00:10:00.000 --> 00:10:05.000\n" + "We assumed it was price. ".repeat(40));
    expect(s.transcript).toBe(true);
    expect(s.segments[0]!.locator).toBe("00:00:01");
    expect(s.segments[0]!.text).not.toMatch(/-->|WEBVTT/);
  });
  it("cites recorder transcripts by their time marks and exported PDF text by page", () => {
    const t = segmentText(`Coach: ${"Hello there, thanks for making the time today. ".repeat(4)}\nClient: Hi.\n00:05:00\nCoach: What is your evidence for that?\nClient: It's 9:00 where I am.\n00:10:00\nCoach: ${"Tell me more. ".repeat(120)}`);
    expect(t.transcript).toBe(true);
    expect(t.segments.map((x) => x.locator)).toEqual(["start", "00:05:00", "00:10:00", "00:10:00"]);
    expect(t.segments[1]!.text).toContain("What is your evidence");
    const both = segmentText(`<PARSED TEXT FOR PAGE: 3 / 20>\nCoach: ${"What makes that hard for them? ".repeat(6)}\n00:10:00\nClient: ${"We do not really know yet. ".repeat(6)}\n<PARSED TEXT FOR PAGE: 4 / 20>\nCoach: ${"Is it tools or knowledge? ".repeat(6)}\n00:15:00\nClient: Knowledge.`);
    expect(both.segments.map((x) => x.locator)).toEqual(["p. 3, start", "p. 3, 00:10:00", "p. 4, 00:10:00", "p. 4, 00:15:00"]);
    const p = segmentText(`Intro note.\n\n<PARSED TEXT FOR PAGE: 1 / 20>\n\n${"Page one talk. ".repeat(40)}\n\n<PARSED TEXT FOR PAGE: 2 / 20>\n\nCoach: What makes that hard?`);
    expect(p.transcript).toBe(false);
    expect(p.segments.map((x) => x.locator)).toEqual(["¶1", "p. 1, ¶1", "p. 2, ¶1"]);
  });
  it("cites ordinary text by paragraph and splits long passages", () => {
    const s = segmentText(`${"First paragraph sentence. ".repeat(60)}\n\n${"Second paragraph sentence. ".repeat(30)}`);
    expect(s.transcript).toBe(false);
    expect(s.segments.every((x) => x.text.length <= LIMITS.segmentChars)).toBe(true);
    expect(s.segments[0]!.locator).toBe("¶1");
    expect(s.segments.at(-1)!.locator).toBe("¶2");
  });
  it("reads Word documents by paragraph", async () => {
    const x = await extractEvidence("brief.docx", docx(["A &amp; B agreed the scope of the work in the first week.".repeat(12), "Second paragraph of the report."]));
    expect(x.status).toBe("extracted"); expect(x.format).toBe("docx");
    expect(x.segments[0]!.text).toContain("A & B agreed");
    expect(x.segments.at(-1)!.locator).toBe("¶2");
  });
  it("reads PowerPoint in presentation order with speaker notes per slide", async () => {
    const x = await extractEvidence("deck.pptx", pptx());
    expect(x.status).toBe("extracted");
    expect(x.segments.map((s) => s.locator)).toEqual(["slide 1", "slide 1 speaker notes", "slide 2"]);
    expect(x.segments[0]!.text).toContain("Shown first");
    expect(x.segments[2]!.text).toContain("members & renewals");
  });
});

describe("unsupported and unreadable inputs are stated, never guessed", () => {
  it("keeps images but does not read them", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const x = await extractEvidence("wall.png", png);
    expect(x.status).toBe("needs_text"); expect(x.segments).toEqual([]);
  });
  it("rejects legacy Office, spreadsheets, unknown and renamed files", async () => {
    expect((await extractEvidence("old.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]))).status).toBe("unsupported");
    expect((await extractEvidence("data.xlsx", zipSync({ "xl/workbook.xml": strToU8("<x/>") }))).status).toBe("unsupported");
    expect((await extractEvidence("tool.exe", new Uint8Array([0x4d, 0x5a, 1, 2]))).status).toBe("unsupported");
    expect((await extractEvidence("notes.txt", new Uint8Array([0xff, 0xfe, 0x00, 0x41]))).status).toBe("error");
    expect((await extractEvidence("fake.pdf", strToU8("%PDF-1.7 not really a pdf"))).status).toBe("error");
    expect((await extractEvidence("empty.txt", new Uint8Array())).status).toBe("error");
  });
});

describe("bounded ZIP handling", () => {
  it("opens supported files, reports the rest, and never opens nested archives", async () => {
    const zip = zipSync({ "notes/session.txt": strToU8("The coach asked the board what they knew versus assumed."), "report.docx": docx(["Board report paragraph with enough words to be read."]), "inner.zip": zipSync({ "a.txt": strToU8("hidden") }), "__MACOSX/._x": strToU8("x"), ".DS_Store": strToU8("x"), "tool.bin": new Uint8Array([1, 2, 3]) });
    const x = await extractEvidence("package.zip", zip);
    expect(x.status).toBe("container");
    const byPath = Object.fromEntries(x.children!.map((c) => [c.path, c.extracted.status]));
    expect(byPath).toEqual({ "notes/session.txt": "extracted", "report.docx": "extracted", "inner.zip": "unsupported", "tool.bin": "unsupported" });
  });
  it("refuses unsafe paths before unpacking anything", async () => {
    for (const name of ["../escape.txt", "/abs.txt", "a\\b.txt", "C:/x.txt", "ok/../../x"]) expect(unsafeEntryName(name)).toBe(true);
    expect(unsafeEntryName("notes/session 1.txt")).toBe(false);
    const x = await extractEvidence("bad.zip", zipSync({ "../escape.txt": strToU8("x") }));
    expect(x.status).toBe("error"); expect(x.children).toBeUndefined();
  });
  it("refuses too many entries, oversized entries, oversized totals and extreme expansion from the directory alone", () => {
    const entry = (name: string, originalSize: number, size = originalSize) => ({ name, originalSize, size });
    expect(() => planArchive(Array.from({ length: LIMITS.zipEntries + 1 }, (_, i) => entry(`f${i}.txt`, 10)))).toThrow(/limit is 40/);
    expect(() => planArchive([entry("big.pdf", LIMITS.zipEntryBytes + 1)])).toThrow(/larger than 8 MB/);
    expect(() => planArchive(Array.from({ length: 5 }, (_, i) => entry(`f${i}.pdf`, 7 * 1048576)))).toThrow(/larger than 30 MB/);
    expect(() => planArchive([entry("bomb.txt", 5 * 1048576, 1000)])).toThrow(/suspiciously/);
    expect(() => planArchive([entry("dir/", 0)])).toThrow(/empty/);
  });
  it("a real highly compressible archive is refused as a whole", async () => {
    const x = await extractEvidence("bomb.zip", zipSync({ "zeros.txt": new Uint8Array(4 * 1048576) }, { level: 9 }));
    expect(x.status).toBe("error"); expect(x.note).toMatch(/suspiciously/);
    expect(listZip(zipSync({ "a.txt": strToU8("hello") }))).toHaveLength(1);
  });
  it("reports damaged archives as unreadable", async () => {
    const zip = zipSync({ "a.txt": strToU8("hello world ".repeat(50)) });
    expect((await extractEvidence("broken.zip", zip.slice(0, 40))).status).toBe("error");
  });
});
