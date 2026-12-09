/**
 * Builds the BCSE497J project report for Tap2Explain / RhymeTextVQA.
 *
 *   node fill_project_report.mjs      (run from a directory where `docx` is installed)
 *
 * Inputs : research/report_figures/*.png                (python research/report_figures/make_figures.py)
 *          research/report_figures/ablation_results.json (per-seed ablation metrics + lookup baselines)
 * Output : ~/Downloads/BCSE497J_PROJECT_REPORT_FINAL.docx
 *
 * Every number in Chapter 6 is computed from ablation_results.json; no result is typed by hand.
 */
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  NumberFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  StyleLevel,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import fs from "fs";
import os from "os";
import path from "path";

const REPO = "/Users/nikhilkumar/pjt1/context-aware-system";
const FIG = path.join(REPO, "research", "report_figures");
const OUT = path.join(os.homedir(), "Downloads", "BCSE497J_PROJECT_REPORT_FINAL.docx");

const TITLE =
  "TAP2EXPLAIN: CONTEXT-AWARE UNDERSTANDING OF CHILDREN’S RHYME BOOKS USING SLA-INSPIRED TSS, SCP AND VA MODULES";
// STUDENTS[0] submits the report and signs the declaration and acknowledgement.
const STUDENTS = [
  { name: "NIKHIL KUMAR", reg: "23BPS1150" },
  { name: "DIVYANSH MISHRA", reg: "23BCE5071" },
  { name: "PRANEETH SANGNAL", reg: "23BPS1113" },
];
const GUIDE = "Prof. Pravin Renold A";
const GUIDE_DESIG = "School of Computer Science and Engineering";
const PROGRAM = "Computer Science and Engineering";
const HOD = "Dr. S. Renuka Devi";
const MONTH = "November, 2025";

// A4 with VIT margins (DXA, 1 cm ≈ 567)
const PAGE_W = 11906;
const PAGE_H = 16838;
const M_LEFT = 2160;
const M_RIGHT = 1440;
const M_TOP = 1440;
const M_BOTTOM = 1440;
const CONTENT_W = PAGE_W - M_LEFT - M_RIGHT;
const FONT = "Times New Roman";
const MONO = "Courier New";

// ------------------------------------------------------------------ results
const RAW = JSON.parse(fs.readFileSync(path.join(FIG, "ablation_results.json"), "utf8"));
const ORDER = ["none", "tss", "scp", "va", "tss_scp", "full"];
const LABEL = {
  none: "none (no relation modules)",
  tss: "TSS only",
  scp: "SCP only",
  va: "VA only",
  tss_scp: "TSS + SCP",
  full: "full (TSS + SCP + VA)",
};
const SHORT = { none: "none", tss: "TSS-only", scp: "SCP-only", va: "VA-only", tss_scp: "TSS + SCP", full: "full" };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const std = (a) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
const pct = (x) => (100 * x).toFixed(1);
const S = {};
for (const k of ORDER) {
  const runs = RAW.runs[k];
  const col = (f) => runs.map(f);
  S[k] = {
    val: col((r) => r.val_vqa_acc),
    test: col((r) => r.test_vqa_acc),
    anls: col((r) => r.test_anls),
    epochs: col((r) => r.epochs_run),
    type: Object.fromEntries(
      ["text", "object", "relation"].map((t) => [t, mean(col((r) => r.test_by_type[t]))])
    ),
  };
}
const ms = (a) => `${pct(mean(a))} ± ${pct(std(a))}`;
const SEEDS = RAW.seeds.join(", ");
const NSEED = RAW.seeds.length;
const byMean = [...ORDER].sort((a, b) => mean(S[b].test) - mean(S[a].test));
const BEST = byMean[0];
const WORST = byMean[byMean.length - 1];
const GAP_MEANS = 100 * (mean(S[BEST].test) - mean(S[WORST].test));
const seedRange = (k) => 100 * (Math.max(...S[k].test) - Math.min(...S[k].test));
const MAX_RANGE_KEY = [...ORDER].sort((a, b) => seedRange(b) - seedRange(a))[0];
const MAX_RANGE = seedRange(MAX_RANGE_KEY);
const ALL_TEST = ORDER.flatMap((k) => S[k].test);
const LOOK = RAW.lookup; // question-only and question+rhyme lookup baselines
// Per-rhyme statistics, per-template accuracy, sample predictions, training histories, timing and latency.
const EXTRA = JSON.parse(fs.readFileSync(path.join(FIG, "report_extra.json"), "utf8"));
const ORIG = RAW.original_single_seed; // the first reported none/full run

// ------------------------------------------------------------------ text helpers
// Inline markup: *italic*, **bold**, _{sub}, ^{sup}
function rich(text, base = {}) {
  const runs = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|_\{[^}]*\}|\^\{[^}]*\})/g;
  let last = 0;
  let m;
  const push = (s, o = {}) =>
    s &&
    runs.push(
      new TextRun({
        text: s,
        font: base.font ?? FONT,
        size: o.size ?? base.size ?? 24,
        bold: o.bold ?? base.bold ?? false,
        italics: o.italics ?? base.italics ?? false,
        subScript: o.sub,
        superScript: o.sup,
        color: base.color,
      })
    );
  while ((m = re.exec(text))) {
    push(text.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith("**")) push(tok.slice(2, -2), { bold: true });
    else if (tok.startsWith("*")) push(tok.slice(1, -1), { italics: true });
    else if (tok.startsWith("_{")) push(tok.slice(2, -1), { sub: true });
    else push(tok.slice(2, -1), { sup: true });
    last = m.index + tok.length;
  }
  push(text.slice(last));
  return runs;
}

function para(text, o = {}) {
  return new Paragraph({
    alignment: o.align ?? AlignmentType.JUSTIFIED,
    spacing: { after: o.after ?? 160, before: o.before ?? 0, line: o.line ?? 360 },
    indent: o.indent,
    keepNext: o.keepNext,
    pageBreakBefore: o.pageBreakBefore,
    children: rich(text, o),
  });
}

const paras = (list) => list.map((p) => para(p));

function center(text, o = {}) {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: o.after ?? 120, before: o.before ?? 0, line: 360 },
    pageBreakBefore: o.pageBreakBefore,
    children: rich(text, o),
  });
}

const blank = (n = 1) => Array.from({ length: n }, () => new Paragraph({ children: [] }));

// breakBefore is false for the first paragraph of a section: the section break already starts a
// new page, and a second break shows up as a blank page in WPS and LibreOffice.
function frontTitle(text, { toc = true, breakBefore = true } = {}) {
  return new Paragraph({
    heading: toc ? HeadingLevel.HEADING_1 : undefined,
    style: toc ? undefined : "FrontTitle",
    alignment: AlignmentType.CENTER,
    pageBreakBefore: breakBefore,
    spacing: { after: 360, line: 360 },
    children: [new TextRun({ text, font: FONT, size: 28, bold: true })],
  });
}

function chapter(num, name) {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      pageBreakBefore: num !== 1, // Chapter 1 opens its own section (see frontTitle)
      spacing: { after: 120, line: 360 },
      children: [new TextRun({ text: `CHAPTER ${num}`, font: FONT, size: 32, bold: true })],
    }),
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      alignment: AlignmentType.CENTER,
      spacing: { after: 360, line: 360 },
      children: [new TextRun({ text: name.toUpperCase(), font: FONT, size: 32, bold: true })],
    }),
  ];
}

const h2 = (title) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    spacing: { before: 280, after: 140, line: 360 },
    children: [new TextRun({ text: title.toUpperCase(), font: FONT, size: 26, bold: true })],
  });

const h3 = (title) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_3,
    keepNext: true,
    spacing: { before: 200, after: 100, line: 360 },
    children: [new TextRun({ text: title, font: FONT, size: 24, bold: true })],
  });

const bullets = (items, align = AlignmentType.JUSTIFIED) =>
  items.map(
    (item) =>
      new Paragraph({
        numbering: { reference: "bullets", level: 0 },
        alignment: align,
        spacing: { after: 100, line: 340 },
        children: rich(item),
      })
  );

// Each numbered list gets its own instance so that numbering restarts at 1.
let listInstance = 0;
const numbered = (items) => {
  listInstance += 1;
  const instance = listInstance;
  return items.map(
    (item) =>
      new Paragraph({
        numbering: { reference: "numbers", level: 0, instance },
        alignment: AlignmentType.JUSTIFIED,
        spacing: { after: 100, line: 340 },
        children: rich(item),
      })
  );
};

// Display equation: centred, italic, number at the right margin.
const eq = (body, num) =>
  new Paragraph({
    tabStops: [
      { type: TabStopType.CENTER, position: Math.round(CONTENT_W / 2) },
      { type: TabStopType.RIGHT, position: CONTENT_W },
    ],
    spacing: { before: 80, after: 140, line: 320 },
    children: [
      new TextRun({ text: "\t", font: FONT }),
      ...rich(body, { italics: true }),
      new TextRun({ text: `\t(${num})`, font: FONT, size: 24 }),
    ],
  });

const code = (lines) =>
  lines.map(
    (l, i) =>
      new Paragraph({
        spacing: { after: i === lines.length - 1 ? 200 : 0, line: 260 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F3F1" },
        indent: { left: 200, right: 200 },
        children: [new TextRun({ text: l || " ", font: MONO, size: 17 })],
      })
  );

// Code listing: caption above, monospace block kept on one page where possible.
const listing = (label, caption, lines) => [
  new Paragraph({
    style: "ListingCaption",
    keepNext: true,
    children: [new TextRun({ text: `${label}: `, font: FONT, size: 21, bold: true }), ...rich(caption, { size: 21 })],
  }),
  ...lines.map(
    (l, i) =>
      new Paragraph({
        keepNext: i < lines.length - 1,
        keepLines: true,
        spacing: { after: i === lines.length - 1 ? 220 : 0, line: 250 },
        shading: { type: ShadingType.CLEAR, color: "auto", fill: "F3F3F1" },
        indent: { left: 200, right: 200 },
        children: [new TextRun({ text: l || " ", font: MONO, size: 16 })],
      })
  ),
];

// ------------------------------------------------------------------ figures & tables
function pngSize(file) {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function figure(file, label, caption, widthIn = 5.75) {
  const full = path.join(FIG, file);
  const { w, h } = pngSize(full);
  const wpx = Math.round(widthIn * 96);
  const hpx = Math.round((wpx * h) / w);
  // The first sentence is the figure title listed in the List of Figures; the rest is a description below it.
  const split = caption.match(/^(.+?\.)\s+(.+)$/);
  const title = split ? split[1] : caption;
  const desc = split ? split[2] : null;
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 160, after: 80 },
      children: [
        new ImageRun({
          type: "png",
          data: fs.readFileSync(full),
          transformation: { width: wpx, height: hpx },
          altText: { title: label, description: caption, name: label },
        }),
      ],
    }),
    new Paragraph({
      style: "FigureCaption",
      keepNext: !!desc,
      spacing: desc ? { before: 60, after: 40, line: 276 } : undefined,
      children: [
        new TextRun({ text: `${label}: `, font: FONT, size: 22, bold: true }),
        ...rich(title, { size: 22 }),
      ],
    }),
    ...(desc ? [new Paragraph({ style: "FigureNote", children: rich(desc, { size: 20 }) })] : []),
  ];
}

const RULE = { style: BorderStyle.SINGLE, size: 12, color: "000000" };
const THIN = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
const NONE = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

/** Three-rule academic table (top, header and bottom rules; no vertical lines). */
function table(label, caption, headers, rows, o = {}) {
  const widths = o.widths
    ? o.widths.map((f) => Math.round(f * CONTENT_W))
    : headers.map(() => Math.floor(CONTENT_W / headers.length));
  widths[widths.length - 1] += CONTENT_W - widths.reduce((s, x) => s + x, 0);
  const hl = new Set(o.highlight ?? []);
  const sep = new Set(o.separators ?? []);
  const cell = (txt, i, { header = false, rowIdx = -1, last = false } = {}) =>
    new TableCell({
      width: { size: widths[i], type: WidthType.DXA },
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      shading: hl.has(rowIdx) ? { type: ShadingType.CLEAR, color: "auto", fill: "E8E8E6" } : undefined,
      borders: {
        top: header ? RULE : sep.has(rowIdx) ? THIN : NONE,
        bottom: header ? THIN : last ? RULE : NONE,
        left: NONE,
        right: NONE,
      },
      children: [
        new Paragraph({
          alignment: i === 0 || o.leftAll ? AlignmentType.LEFT : AlignmentType.CENTER,
          spacing: { after: 0, line: 260 },
          children: rich(String(txt), { size: o.size ?? 20, bold: header }),
        }),
      ],
    });
  const out = [];
  if (label) {
    out.push(
      new Paragraph({
        style: "TableCaption",
        keepNext: true,
        children: [new TextRun({ text: `${label}: `, font: FONT, size: 22, bold: true }), ...rich(caption, { size: 22 })],
      })
    );
  }
  out.push(
    new Table({
      width: { size: CONTENT_W, type: WidthType.DXA },
      columnWidths: widths,
      rows: [
        new TableRow({ tableHeader: true, children: headers.map((h, i) => cell(h, i, { header: true })) }),
        ...rows.map(
          (r, ri) =>
            new TableRow({
              cantSplit: true,
              children: r.map((c, i) => cell(c, i, { rowIdx: ri, last: ri === rows.length - 1 })),
            })
        ),
      ],
    })
  );
  out.push(o.note ? para(o.note, { size: 19, after: 220, line: 260, before: 60 }) : para("", { after: 120 }));
  return out;
}

// ================================================================== FRONT MATTER
const cover = [
  center("A project report on", { size: 24, italics: true, after: 240 }),
  center(TITLE, { size: 36, bold: true, after: 360 }),
  center("Submitted in partial fulfilment for the award of the degree of", { size: 26, italics: true, after: 160 }),
  center(`Bachelor of Technology in ${PROGRAM}`, { size: 32, bold: true, after: 300 }),
  center("by", { size: 26, italics: true, after: 160 }),
  ...STUDENTS.map((s) => center(`${s.name} (${s.reg})`, { size: 28, bold: true, after: 80 })),
  ...blank(5),
  center("SCHOOL OF COMPUTER SCIENCE AND ENGINEERING", { size: 28, bold: true }),
  center("VELLORE INSTITUTE OF TECHNOLOGY, CHENNAI", { size: 26, bold: true }),
  center(MONTH, { size: 24 }),
];

const titlePage = [
  center(TITLE, { size: 36, bold: true, after: 360, pageBreakBefore: true }),
  center("Submitted in partial fulfilment for the award of the degree of", { size: 26, italics: true, after: 160 }),
  center(`Bachelor of Technology in ${PROGRAM}`, { size: 32, bold: true, after: 300 }),
  center("by", { size: 26, italics: true, after: 160 }),
  ...STUDENTS.map((s) => center(`${s.name} (${s.reg})`, { size: 28, bold: true, after: 80 })),
  ...blank(7),
  center("SCHOOL OF COMPUTER SCIENCE AND ENGINEERING", { size: 28, bold: true }),
  center("VELLORE INSTITUTE OF TECHNOLOGY, CHENNAI", { size: 26, bold: true }),
  center(MONTH, { size: 24 }),
];

const label = (text, align = AlignmentType.LEFT, after = 80) =>
  new Paragraph({ alignment: align, spacing: { after, line: 360 }, children: [new TextRun({ text, font: FONT, size: 24, bold: true })] });

const declaration = [
  frontTitle("DECLARATION", { toc: false, breakBefore: false }),
  para(
    `I hereby declare that the thesis entitled “${TITLE}” submitted by ${STUDENTS[0].name} (${STUDENTS[0].reg}), for the award of the degree of Bachelor of Technology in ${PROGRAM}, Vellore Institute of Technology, Chennai is a record of bonafide work carried out by me under the supervision of ${GUIDE}.`
  ),
  para(
    "I further declare that the work reported in this thesis has not been submitted and will not be submitted, either in part or in full, for the award of any other degree or diploma in this institute or any other institute or university."
  ),
  ...blank(5),
  label("Place: Chennai"),
  label("Date: _______________", AlignmentType.LEFT, 200),
  label("Signature of the Candidate", AlignmentType.RIGHT),
  new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: STUDENTS[0].name, font: FONT, size: 24 })] }),
];

const certificate = [
  frontTitle("CERTIFICATE", { toc: false }),
  center("School of Computer Science and Engineering", { size: 24, bold: true, after: 240 }),
  para(
    `This is to certify that the report entitled “${TITLE}” is prepared and submitted by ${STUDENTS.map((s) => `${s.name} (${s.reg})`).join(", ")} to Vellore Institute of Technology, Chennai, in partial fulfillment of the requirement for the award of the degree of Bachelor of Technology in ${PROGRAM} is a bonafide record carried out under my guidance. The project fulfills the requirements as per the regulations of this University and in my opinion meets the necessary standards for submission. The contents of this report have not been submitted and will not be submitted either in part or in full, for the award of any other degree or diploma and the same is certified.`
  ),
  ...blank(2),
  label("Signature of the Guide: ____________________"),
  label(`Name: ${GUIDE}`),
  label("Date: _______________", AlignmentType.LEFT, 300),
  ...blank(1),
  new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_W }],
    spacing: { after: 80, line: 360 },
    children: [
      new TextRun({ text: "Signature of the Examiner", font: FONT, size: 24, bold: true }),
      new TextRun({ text: "\tSignature of the Examiner", font: FONT, size: 24, bold: true }),
    ],
  }),
  new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_W }],
    spacing: { after: 300, line: 360 },
    children: [
      new TextRun({ text: "Name: _______________", font: FONT, size: 24 }),
      new TextRun({ text: "\tName: _______________", font: FONT, size: 24 }),
    ],
  }),
  center(`Approved by the Head of Department, B.Tech. ${PROGRAM}`, { size: 24, bold: true }),
  center(`Name: ${HOD}`, { size: 24, bold: true }),
  center("Date: _______________", { size: 24, bold: true }),
];

// Metrics beyond accuracy: python research/report_figures/compute_extra_metrics.py
const XM = JSON.parse(fs.readFileSync(path.join(FIG, "extra_metrics.json"), "utf8"));
const SST = XM.seed_statistics;
const RK = XM.ranker;
const RD = XM.readability;
const TG = XM.tap_grounding;
// Live explanation latency: research/report_figures/measure_live_latency.py (backend running, key set)
const LIVE = JSON.parse(fs.readFileSync(path.join(FIG, "live_latency.json"), "utf8"));
const d1 = (x) => Number(x).toFixed(1);
const d2 = (x) => Number(x).toFixed(2);
const p0 = (x) => (100 * x).toFixed(0);
const p1 = (x) => (100 * x).toFixed(1);
const LRN = RK.ranking.learned_loro;
const BLD = RK.ranking.fixed_blend;

const abstract = [
  frontTitle("ABSTRACT"),
  para(
    "A child who is learning to read often stops at a word or a picture and asks what it means. A good answer depends on the rest of the verse and on the illustration, not only on a dictionary entry. Research on text-based visual question answering (TextVQA) meets a similar difficulty: before a model can answer, it has to decide which pieces of text in an image belong together. The Separate, Locate and Align (SLA) framework handles this with three relation cues, a semantic separator (TSS), a spatial distance prior (SCP) and a colour-similarity prior (VA). This project moves those cues to illustrated nursery-rhyme pages and builds **Tap2Explain**, a reading companion in which a child taps a word or a picture and hears a short explanation pitched at a five-to-eight-year-old."
  ),
  para(
    "Four pieces of work are reported. **RhymeTextVQA** is a licence-tracked pipeline that turns 12 public-domain rhymes into 60 page images with 1,325 verse-line-labelled word boxes, 165 illustration objects and 1,405 question–answer pairs. **RhymeSLA** is a 2.28-million-parameter model trainable on a CPU, in which the TSS separator is conditioned on the verse line and SCP distance bins and gated VA colour affinity act as attention biases. A **rhyme hierarchy** (word, line, couplet, rhyme) and a **learned softmax relation ranker** name the type of each word pair, for example object–colour or couplet rhyme, and replace an earlier fixed weighted blend of the three cues. The **Tap2Explain** web application adds picture-aware tap resolution, an adaptive choice of teaching move, spoken output and an offline fallback."
  ),
  para(
    `Six module ablations were each trained with ${NSEED} seeds. The TSS-only model obtained the highest mean test accuracy, ${d1(SST.tss.test_mean)}% (95% confidence interval ${d1(SST.tss.ci95[0])}–${d1(SST.tss.ci95[1])}%), against ${d1(SST.none.test_mean)}% for the model without relation modules: ${d1(SST.tss.delta_vs_none)} points higher, ${d1(SST.tss.rel_error_reduction)}% fewer errors and a large effect size (Cohen’s *d* = ${d2(SST.tss.cohen_d)}). It was also the most stable configuration, with a coefficient of variation of ${d1(SST.tss.cv)}% against ${d1(SST.none.cv)}%. With three seeds the gain is not statistically significant (Welch’s *p* = ${d2(SST.tss.welch_p)}), and a lookup diagnostic shows that the question-level split rewards memorisation, so the module comparison is reported as indicative only. With whole rhymes held out, the learned ranker placed a correct partner first for ${p0(LRN.p_at_1)}% of tapped words (mean reciprocal rank ${d2(LRN.mrr)}), against ${p0(BLD.p_at_1)}% (${d2(BLD.mrr)}) for the fixed blend. Its sentences score below grade 1 on the Flesch–Kincaid scale and contain no technical terms, compared with grade ${d1(RD.relation_label_wording.fk_grade)} for the earlier relation labels, and ${d1(TG.conditions.noise_12px.word)}% of word taps still reach the intended word under simulated 12-pixel finger noise.`
  ),
  para("**Keywords:** TextVQA, scene text, SLA, context relation, nursery rhymes, early literacy, relation ranking, readability, explainable interfaces", { after: 0 }),
];

const ack = [
  frontTitle("ACKNOWLEDGEMENT"),
  para(
    `This project owes most to ${GUIDE}, ${GUIDE_DESIG}, Vellore Institute of Technology, Chennai. Each review meeting with our guide sharpened the question we were asking, and the comments on our early drafts changed how we tested and reported our own numbers.`
  ),
  para(
    "VIT gave us the laboratories, the time and the freedom to build Tap2Explain, and for that we are grateful to Dr. G. Viswanathan (Honourable Chancellor), to Mr. Sankar Viswanathan, Dr. Sekar Viswanathan and Dr. G. V. Selvam (Vice Presidents), to Dr. Sandhya Pentareddy (Executive Director), to Ms. Kadhambari S. Viswanathan (Assistant Vice-President), to Dr. V. S. Kanchana Bhaaskaran (Vice-Chancellor), to Dr. T. Thyagarajan (Pro-Vice Chancellor, VIT Chennai) and to Dr. P. K. Manoharan (Additional Registrar)."
  ),
  para(
    "Within the School of Computer Science and Engineering, Dr. Viswanathan V (Dean) and the Associate Deans, Dr. Nithyanandam P, Dr. Suganya G and Dr. Sweetlin Hemalatha C, kept the capstone programme running smoothly, and we appreciate their help."
  ),
  para(
    `${HOD}, Head of the Department for B.Tech. ${PROGRAM}, and the capstone coordinators organised the reviews at which this work was examined, and we thank them for it.`
  ),
  para(
    "Many people helped in smaller ways: teachers and staff at VIT Chennai, the volunteers who maintain the open-source libraries listed in Chapter 5, and our families and friends, who put up with long evenings of training runs."
  ),
  ...blank(2),
  label("Place: Chennai"),
  label("Date: _______________", AlignmentType.LEFT, 200),
  new Paragraph({
    alignment: AlignmentType.RIGHT,
    children: [new TextRun({ text: `${STUDENTS[0].name} (${STUDENTS[0].reg})`, font: FONT, size: 24, bold: true })],
  }),
];

const contents = [frontTitle("CONTENTS", { toc: false }), new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-2" })];
const listFigures = [
  frontTitle("LIST OF FIGURES"),
  // \t matches style *names* ("Figure Caption"), not style ids.
  new TableOfContents("List of Figures", { hyperlink: true, stylesWithLevels: [new StyleLevel("Figure Caption", 1)] }),
];
const listTables = [
  frontTitle("LIST OF TABLES"),
  new TableOfContents("List of Tables", { hyperlink: true, stylesWithLevels: [new StyleLevel("Table Caption", 1)] }),
];

const acronyms = [
  frontTitle("LIST OF ACRONYMS"),
  ...table(
    null,
    null,
    ["Acronym", "Expansion"],
    [
      ["ANLS", "Average Normalised Levenshtein Similarity"],
      ["API", "Application Programming Interface"],
      ["CPU", "Central Processing Unit"],
      ["JSONL", "JSON Lines (one JSON record per line)"],
      ["KL", "Kullback–Leibler (divergence)"],
      ["OCR", "Optical Character Recognition"],
      ["QA", "Question–Answer (pair)"],
      ["REST", "Representational State Transfer"],
      ["SaL", "Separate and Locate"],
      ["SCP", "Spatial Circle Position"],
      ["SLA", "Separate, Locate and Align"],
      ["ST-VQA", "Scene Text Visual Question Answering (dataset)"],
      ["TextVQA", "Text-based Visual Question Answering"],
      ["TSS", "Text Semantic Separate"],
      ["UI", "User Interface"],
      ["VA", "Visual Align"],
      ["VQA", "Visual Question Answering"],
    ],
    { widths: [0.25, 0.75], leftAll: true, size: 22 }
  ),
];

// ================================================================== CHAPTER 1
const ch1 = [
  ...chapter(1, "Introduction"),
  h2("1.1 Background"),
  ...paras([
    "For many children, nursery rhymes are the first printed texts they meet. A rhyme page usually carries a few short lines with a strong beat and plenty of repetition, together with a picture of the people, animals and objects named in the verse. When a child puts a finger on “sheep” in *Baa, Baa, Black Sheep*, an adult reading along rarely gives a definition. They connect the word to “black”, to “wool” and to the animal in the drawing. A digital reading aid helps only if it can make the same connections.",
    "In computer vision, the nearest research problem is visual question answering (VQA): a person asks something in plain language about a picture, and the program replies [9]. TextVQA narrows this to questions that can only be answered by reading print inside the picture, for example the shop name over a door or the route number on a bus [3], [4]. Getting such an answer means reading the letters, knowing where each word sits, and judging which of the words are relevant. Our work is about that last judgement: which words go with which.",
  ]),
  h2("1.2 The Context-Relation Problem in Scene Text"),
  ...paras([
    "An optical character recognition (OCR) engine returns a flat list of words, roughly ordered from the top left of the image to the bottom right. If a model reads that list as a sentence, it implicitly assumes that words next to each other in the list are related in meaning. The assumption often fails in photographs of streets or shop shelves, where one OCR line can mix a brand name, a price and a warning notice.",
    "Fang *et al.* tackle this directly, first in SaL [2] and then in SLA [1]. SLA examines every pair of text tokens from three angles: whether the two words read as one phrase (TSS), how far apart their boxes are (SCP) and whether they are printed in a similar colour (VA). Each angle is turned into a learnable signal inside the transformer, so the model does not have to discover these regularities on its own. Chapter 2 places these modules among the other approaches.",
  ]),
  h2("1.3 Why Nursery-Rhyme Picture Books"),
  ...paras([
    "Rhyme pages are a good fit for the SLA cues. Verse lines are explicit, so belonging to the same line is a dependable sign that words form a phrase. Text and pictures are placed deliberately, so distance on the page carries meaning. Titles, verse and labels tend to be printed in different styles, which a colour cue can pick up. The user is also unusual: a five-year-old needs two or three simple sentences, preferably spoken, rather than a one-word answer.",
    "The educational case is equally concrete. India’s National Education Policy 2020 treats foundational literacy as a priority of the early grades [19], and rhymes are used in primary classrooms to build vocabulary and an ear for sounds. Work on how people learn finds that feedback is most effective when it arrives while the learner is attending to the material and when it links new information to what the learner already knows [18]. Shared picture-book reading in which the adult asks questions and expands on the child’s remarks measurably improves early vocabulary [35]. A tap marks exactly the moment and place of the child’s attention. Figure 1.1 follows one tap from the page to the explanation in the running application, next to the offline track that trains and tests a model on the same pages.",
  ]),
  ...figure("fig1_1_overview.png", "Figure 1.1", "Overview of Tap2Explain. Touching an actual RhymeTextVQA page selects the word “sheep”, the live application scores the surrounding words with TSS, SCP and VA, and the child receives a short explanation. Separately, the offline track trains and tests RhymeSLA on these same pages."),
  h2("1.4 Problem Statement"),
  para(
    "The project designs, builds and evaluates a reading assistant for English nursery-rhyme books that explains a tapped word or picture through its context on the page. The system has to:"
  ),
  ...numbered([
    "carry the TSS, SCP and VA relation cues of SLA over to pages organised by verse lines;",
    "decide whether a tap falls on a word or on part of the illustration, and find the words and objects related to it;",
    "turn that context into a short spoken explanation a young child can follow, and measure each of these steps with a metric suited to it.",
  ]),
  h2("1.5 Objectives"),
  ...numbered([
    "Analyse SaL and SLA and decide how each relation cue has to change for verse-structured picture-book pages.",
    "Create RhymeTextVQA: draw pages from public-domain rhymes, record the licence of each, and save every word box with its verse line, every picture object with a relation hint, and question–answer pairs in the TextVQA format.",
    "Write RhymeSLA, a small network in which TSS, SCP and VA can each be turned on or off, and train its six variants (none, tss, scp, va, tss_scp, full) under three random seeds apiece.",
    "Design a rhyme hierarchy and a learned relation ranker that names the type of each word pair, together with an adaptive policy that chooses the next teaching move.",
    "Develop the Tap2Explain web application with a kids mode, word and picture taps, spoken output and an offline fallback.",
    "Evaluate the model with accuracy, ANLS, confidence intervals, significance tests and effect sizes; the ranker with precision, recall, F1, Cohen’s κ, mean reciprocal rank and nDCG; the explanations with readability formulas; and tap grounding under simulated finger noise.",
  ]),
  h2("1.6 Scope and Limitations"),
  ...paras([
    "The study covers public-domain English nursery rhymes, a closed-vocabulary answer classifier and a web application that runs on a laptop CPU. The pages used for training and testing are rendered by our own pipeline with labelled placeholder shapes, so OCR boxes are exact and the experiment isolates layout and verse structure from recognition errors. The library served by the application was later rebuilt with public-domain illustrations (36 pages), and the tap-grounding test in Chapter 6 uses those pages. Photographs and PDFs uploaded by a user go through EasyOCR or the PDF text layer but are not part of the quantitative evaluation.",
    "SLA itself is not re-trained on TextVQA or ST-VQA, no large pre-trained decoder is used to answer questions, and the system has not yet been tried with children or teachers. Chapters 6 and 7 return to these limits.",
  ]),
  h2("1.7 Organisation of the Report"),
  para(
    "Chapter 2 describes how the literature was searched and coded and what the surveyed studies imply for this project. Chapter 3 formalises the task and presents the method: the dataset, the RhymeSLA model and its training objective, tap resolution, relation scoring, the rhyme hierarchy and learned ranker, the adaptive teaching policy, explanation generation and the evaluation metrics. Chapter 4 covers the system architecture, data model and tap-processing flow, and Chapter 5 the implementation and tests. Chapter 6 reports the multi-seed ablation study with statistical analysis, the ranker, readability and tap-grounding evaluations, and qualitative examples. Chapter 7 concludes and lists future work. Sections are numbered 1.1 and 1.1.1; figures, tables, listings, algorithms and equations follow the chapter (Figure 3.1, Table 5.2, Equation 3.4); appendix items use a letter (Figure D.1, Table F.1)."
  ),
];

// ================================================================== CHAPTER 2
const ch2 = [
  ...chapter(2, "Literature Survey"),
  h2("2.1 Review Method"),
  para(
    "A survey is useful only when the reader can see how the studies were chosen and what follows from them. This chapter therefore starts from four review questions derived from the problem statement in Section 1.4, applies a stated search and selection procedure, codes every selected study on the same dimensions, and closes with a synthesis that ties each finding to a design decision in Chapter 3."
  ),
  h3("2.1.1 Review Questions"),
  ...bullets([
    "**RQ1.** How are reading-based VQA systems evaluated, and which measures suit short answers produced from imperfect OCR?",
    "**RQ2.** How do existing models decide which OCR tokens belong together: implicitly, through attention and pre-training, or explicitly, through relation modules?",
    "**RQ3.** Which ideas from layout-aware document understanding carry over to pages whose line structure is known?",
    "**RQ4.** What does research on early reading say about the kind of feedback a tap should produce?",
  ]),
  h3("2.1.2 Search and Selection"),
  para(
    "IEEE Xplore, the ACM Digital Library, the CVF open-access proceedings (CVPR, ICCV, ECCV, WACV), the PMLR proceedings and Google Scholar were searched with combinations of the terms “TextVQA”, “scene text VQA”, “OCR token relation”, “spatial reasoning text VQA”, “layout-aware pre-training”, “document VQA”, “OCR-free document understanding”, “picture book reading” and “readability formula”. The reference lists of SLA [1] and SaL [2] were followed backwards to recover their baselines. A study was retained when all of the following held:"
  ),
  ...bullets([
    "it was published in a peer-reviewed venue (journal, main conference or established workshop series);",
    "it introduced a benchmark, a model or an empirical finding that answers at least one of RQ1–RQ4;",
    "for model papers, it reported results on a public dataset with a stated metric.",
  ]),
  para(
    "Papers that dealt only with text detection or recognition, short abstracts without an evaluation, and papers whose method could not be reconstructed from the text were excluded. Twenty studies met the criteria: six benchmark papers, thirteen model papers and one controlled study of shared picture-book reading. Two further sources, a synthesis of learning research [18] and the Flesch–Kincaid readability formulas [21], support Section 2.6 and the metrics of Chapter 3."
  ),
  h3("2.1.3 Coding Scheme"),
  para(
    "Every retained study was read in full and coded on six dimensions: (D1) task and data; (D2) how relations between text tokens are represented, whether not at all, implicitly by attention or pre-training, through layout embeddings, or by explicit modules; (D3) how the output is produced, by a classifier, a pointer or copy mechanism, or a generative decoder; (D4) whether extra pre-training data are required; (D5) the evaluation measure; and (D6) the use made of the study in this project. Table 2.1 lists the coding, Sections 2.2 to 2.6 discuss the studies by review question, and Table 2.3 in Section 2.7 draws the conclusions."
  ),
  ...table(
    "Table 2.1",
    "The twenty reviewed studies, coded on dimensions D1–D6 of Section 2.1.3.",
    ["Study", "Year, venue", "Task / data (D1)", "Text relations (D2)", "Output (D3)", "Pre-train (D4)", "Metric (D5)", "Use here (D6)"],
    [
      ["VQA [9]", "2015, ICCV", "Open-ended VQA on COCO", "None (no OCR)", "Classifier", "No", "Soft accuracy", "Metric definition"],
      ["TextVQA / LoRRA [3]", "2019, CVPR", "45k questions that need reading", "OCR tokens as a copyable set", "Vocabulary or copy", "No", "Soft accuracy", "Task; main metric"],
      ["ST-VQA [4]", "2019, ICCV", "Scene-text questions", "Benchmark", "Short text", "–", "ANLS", "ANLS for every run"],
      ["OCR-VQA [25]", "2019, ICDAR", "Questions on book covers", "OCR plus cover features", "Classifier", "No", "Accuracy", "Books as a VQA domain"],
      ["TextCaps [27]", "2020, ECCV", "Captions that must read text", "Copy into caption", "Generated caption", "No", "BLEU, CIDEr", "Text woven into prose"],
      ["DocVQA [26]", "2021, WACV", "Questions on scanned documents", "Layout from OCR", "Extracted span", "Varies", "ANLS", "Layout-heavy pages"],
      ["M4C [5]", "2020, CVPR", "TextVQA, ST-VQA", "Implicit, joint transformer", "Pointer decoding", "No", "Acc., ANLS", "Copy decoder (future)"],
      ["SA-M4C [28]", "2020, ECCV", "TextVQA, ST-VQA", "Heads limited to spatial relation types", "Pointer decoding", "No", "Acc., ANLS", "Spatial cue (SCP)"],
      ["SMA [29]", "2022, TPAMI", "TextVQA, ST-VQA", "Typed object–text graph", "Pointer decoding", "No", "Acc., ANLS", "Typed relations"],
      ["TAP [7]", "2021, CVPR", "TextVQA, ST-VQA, TextCaps", "Implicit, relative-position pre-training", "Pointer decoding", "Yes", "Acc., ANLS", "Context"],
      ["LayoutLM [30]", "2020, KDD", "Forms, receipts, documents", "2-D box embeddings", "Token labels", "Yes", "F1, accuracy", "Box input (Eq. 3.3)"],
      ["LaTr [6]", "2022, CVPR", "TextVQA, ST-VQA", "Layout-aware language model", "Generative", "Yes", "Acc., ANLS", "Layout prior"],
      ["LayoutLMv3 [31]", "2022, ACM MM", "Document AI tasks", "Text–image masking, word–patch alignment", "Task heads", "Yes", "F1, ANLS", "Appearance cue (VA)"],
      ["Donut [32]", "2022, ECCV", "Document parsing and VQA", "OCR-free, from pixels", "Generative", "Yes", "Acc., ANLS", "Why OCR is kept"],
      ["Pix2Struct [33]", "2023, ICML", "Screenshots, charts, documents", "OCR-free, screenshot parsing", "Generative", "Yes", "Task metrics", "Why OCR is kept"],
      ["PreSTU [8]", "2023, ICCV", "Scene-text VQA, captioning", "Implicit, OCR-aware pre-training", "Generative", "Yes", "Acc., CIDEr", "Context"],
      ["BLIP-2 [34]", "2023, ICML", "General VQA, captioning", "Left to the language model", "Generated text", "Yes", "Accuracy", "LLM explanation"],
      ["SaL [2]", "2023, ACM MM", "TextVQA, ST-VQA", "Separation plus real positions", "Generative", "No", "Acc., ANLS", "Precursor of TSS, SCP"],
      ["SLA [1]", "2025, TCSVT", "TextVQA, ST-VQA", "Explicit TSS, SCP, VA", "T5 decoder", "No", "Acc., ANLS", "Cues adapted"],
      ["Dialogic reading [35]", "1988, Dev. Psychol.", "Picture-book reading, ages 2–3", "–", "Adult prompts", "–", "Vocabulary tests", "Teaching moves"],
    ],
    { widths: [0.13, 0.1, 0.15, 0.17, 0.12, 0.08, 0.1, 0.15], size: 15, leftAll: true }
  ),
  h2("2.2 Benchmarks and Evaluation Measures (RQ1)"),
  ...paras([
    "**VQA.** The benchmark of Antol *et al.* [9] pairs ordinary photographs with open questions and collects ten human replies to each. A predicted answer earns a full point if three or more of those people gave it, and a fraction of a point if fewer did. TextVQA inherited this soft score, and Chapter 6 uses it as its headline accuracy.",
    "**TextVQA and LoRRA.** Singh *et al.* [3] pointed out that VQA systems of 2019 ignored printed words altogether. Their dataset holds roughly forty-five thousand questions over some twenty-eight thousand photographs, every one of which depends on visible text. In their model, LoRRA, the words found by OCR are appended to the list of possible answers and can be returned as they are, so that reading became part of answering.",
    "**ST-VQA.** In the same year Biten *et al.* [4] published a second scene-text benchmark. Their concern was that one wrong letter makes an exact-match answer worthless even when it is nearly right, so they scored answers by edit-distance similarity instead, with any similarity under one half counted as zero. This is ANLS (Equation 3.28).",
    "**OCR-VQA, TextCaps and DocVQA.** These three datasets push the idea into new kinds of images. OCR-VQA [25] questions are about book covers (who wrote it, what it is called, what kind of book it is), which already treats books as material for VQA. TextCaps [27] asks for a caption rather than a short answer, and the caption must quote the visible text inside a natural sentence, much as our explanations quote the verse. DocVQA [26] uses scanned office documents, where the arrangement of the page says a great deal, and it too reports ANLS.",
    "**Inference for RQ1.** Across these benchmarks a model is summarised by one soft-accuracy or ANLS figure. Nobody reports how much that figure moves between training runs, how large an improvement is in standardised terms, or whether any generated text is readable. We keep accuracy and ANLS so our numbers can be read in the usual way, and Chapter 6 adds intervals, tests, accuracy per question type and for the weakest type, ranking scores and readability.",
  ]),
  h2("2.3 Learning Text Relations Implicitly (RQ2)"),
  ...paras([
    "**M4C.** In the model of Hu *et al.* [5], the question, the detected objects and the OCR words all become vectors of one size and pass together through a single transformer [10]. The reply is assembled one word at a time; at every step the decoder either takes a word from its fixed list or points at one of the OCR words and copies it. Pointing in this way is what lets later systems answer with words they never saw during training, which becomes relevant in Section 6.3.",
    "**SA-M4C.** Kant *et al.* [28] left the M4C pipeline as it was and changed which pairs certain attention heads may look at: a head might only see pairs where one box is above another, or to its left. That this helped is evidence for letting page geometry steer attention, the job SCP does in RhymeSLA.",
    "**SMA.** Gao *et al.* [29] join objects and OCR words in a graph whose edges come in three kinds (between two objects, between an object and a word, and between two words) and run attention that respects those kinds. The point we take from it is that a link should carry a label as well as a weight, which is what our relation ranker returns (Section 3.8).",
    "**TAP and PreSTU.** Both Yang *et al.* [7] and Kil *et al.* [8] improve results by letting the model see scene text while it is pre-trained, with tasks like filling in hidden words, deciding whether an image and a text match, guessing where one word sits relative to another, or continuing the text on an image. Whatever the model learns about word relations ends up spread through its weights, not in any readable form, and the pre-training data are many orders of magnitude beyond a student project.",
    "**BLIP-2.** Li *et al.* [34] keep both a pretrained vision network and a pretrained language model fixed and train only a light bridge between them, after which answers are produced as free text. Any sense of how words on the image connect is then the language model's business. Tap2Explain asks much less of a language model: the relation is already decided, and the model merely says it in words a small child knows, with a template ready if it fails.",
    "**Inference for RQ2.** Learning relations implicitly pays off when there is plenty of data and hardware, yet it gives a teacher nothing to look at. Relations that are explicit and labelled, as in SA-M4C, SMA and SLA, can be drawn on the screen and need much less data to estimate.",
  ]),
  h2("2.4 Layout-Aware and OCR-Free Document Models (RQ3)"),
  ...paras([
    "**LayoutLM and LayoutLMv3.** Xu *et al.* [30] give a BERT-like encoder one extra input per word, a vector for where its box lies on the page, and pre-train it on scanned paperwork. Huang *et al.* [31] go further by hiding parts of both the text and the image during pre-training and by asking the model to match each word to the image patch it came from. Their results say that where a word is and what it looks like are both informative; in our model these become the box term of Equation 3.3 and the VA cue.",
    "**LaTr.** Biten *et al.* [6] pre-train a language model that knows about layout on document collections and then apply it to photographs of scene text, using a vision transformer where earlier systems had a separate object detector. It holds up well when the OCR is wrong, which suggests that knowing the layout can make up for some misread words.",
    "**Donut and Pix2Struct.** Kim *et al.* [32] and Lee *et al.* [33] drop the OCR stage and let one encoder–decoder transformer go from raw pixels to text. Donut learns from artificially generated documents; Pix2Struct learns by turning web-page screenshots into a cut-down form of their HTML.",
    "**Inference for RQ3.** Layout is useful, but the best document models are only good because of pre-training that no laptop could run. A rhyme page, moreover, hands us for free what those models have to guess, namely the verse line of each word, and feeding that line in as a prior (Equation 3.9) costs nothing to learn.",
  ]),
  h2("2.5 Explicit Context Relations: SaL and SLA (RQ2)"),
  para(
    "The question of how words in a photograph should be connected was first taken up by Fang *et al.* in SaL [2]. Words on a sign or a label, unlike words in a paragraph, need not follow any reading order or grammar, so SaL inserts something between them and tells the model where each one really is in the image. SLA [1] turns this into three separate cues, which we describe below in our own words."
  ),
  h3("2.5.1 Text Semantic Separate (TSS)"),
  para(
    "Think of TSS as a marker slipped in between every two neighbouring OCR words before they enter the transformer. The marker is a trainable vector, and over training it learns to say whether the two words on either side belong to one phrase. As a result the encoder is not forced to read the OCR output as a single run-on sentence. SLA learns these markers purely from the data, using what the word regions look like and a mask on attention, with no external hint about phrase boundaries."
  ),
  h3("2.5.2 Spatial Circle Position (SCP)"),
  para(
    "SCP deals with geometry. The gap between the centre points of two words is rounded into one of a small, fixed set of distance classes, and every class has its own trained number that is added to the pair's attention score. Two words that sit near each other on the page can therefore pay strong attention to each other even if the OCR listed them far apart."
  ),
  h3("2.5.3 Visual Align (VA)"),
  para(
    "VA looks at how the print appears. For two word regions it builds colour histograms, compares them one colour channel at a time, lets trained gates decide how much each channel counts, and adds the result to attention as one more bias. Words that share a colour scheme, the way the words of one sign usually do, come out more strongly linked than words printed differently."
  ),
  para(
    "The SLA system feeds these cues with question features, OCR features and object features taken from a Faster R-CNN detector [12], and produces its reply with a T5 encoder–decoder [11]. A few of the accuracies printed in [1] appear in Table 2.2 so that the reader can see how large that setting is; we did not rerun any of them."
  ),
  ...table(
    "Table 2.2",
    "TextVQA accuracies as printed by Fang et al. [1, Table I], given only for scale; none was reproduced here.",
    ["Model", "OCR system", "Pre-training data", "Extra fine-tune", "Val acc. (%)", "Test acc. (%)"],
    [
      ["M4C [5]", "Rosetta-en", "–", "–", "39.40", "39.01"],
      ["LaTr-Base [6]", "Rosetta-en", "–", "–", "44.06", "–"],
      ["TAP [7]", "Rosetta-en", "TextVQA", "–", "44.06", "–"],
      ["SLA-Base [1]", "Rosetta-en", "–", "–", "49.13", "–"],
      ["TAP [7]", "Microsoft-OCR", "TextVQA, ST-VQA, TextCaps, OCR-CC", "ST-VQA", "54.71", "53.97"],
      ["LaTr-Large [6]", "Amazon-OCR", "IDL", "ST-VQA", "61.05", "61.60"],
      ["SLA-Large [1]", "Amazon-OCR", "–", "ST-VQA", "64.91", "64.58"],
    ],
    {
      widths: [0.17, 0.16, 0.27, 0.13, 0.13, 0.14],
      separators: [4],
      note: "Top rows: Rosetta-en OCR [13], trained on TextVQA alone. Bottom rows: no restriction, with better OCR and extra training data. The task, the data and the model sizes all differ from RhymeTextVQA, so these values cannot be set against Chapter 6.",
    }
  ),
  h2("2.6 Supporting Young Readers (RQ4)"),
  ...paras([
    "Of the many findings collected by Bransford *et al.* [18], two bear directly on a reading aid. People understand something new better when it is hooked onto something they know, and a correction or hint does the most good while they are still working on the problem. On a rhyme page, what the young reader already knows is the rest of the verse and the drawing.",
    "Whitehurst *et al.* [35] trained one group of parents of toddlers aged two and three to read “dialogically”: asking open questions, building on what the child said and praising every try. Other parents read as they normally would. A month later, the first group's children scored noticeably higher on standard tests of spoken vocabulary. For us this means a reading aid should not only tell; now and then it should ask the child to point, to answer or to say a sound back.",
    "How hard a text is to read can be approximated from how long its sentences and words are. Flesch Reading Ease and the Flesch–Kincaid grade [21] both turn mean sentence length and mean syllables per word into a single figure, a score in one case and a school year in the other (Equation 3.36). They are blunt tools, yet anyone can recompute them, which makes them a fair check that an explanation is pitched low enough.",
    "**Inference for RQ4.** Explanations should be short, tied to the picture and occasionally interactive. This motivates the kid-sentence templates (Table 3.5), the adaptive teaching moves (Table 3.6) and the readability evaluation in Section 6.6.",
  ]),
  h2("2.7 Synthesis and Research Gap"),
  para("Table 2.3 sets each review question against what the twenty studies show and the design decision it leads to."),
  ...table(
    "Table 2.3",
    "Design consequences of the review for Tap2Explain.",
    ["Question", "Finding across the surveyed studies", "Design decision in this project"],
    [
      ["RQ1 Evaluation", "Single-run accuracy or ANLS per model; no variance, effect sizes or explanation quality", "Accuracy and ANLS kept; seeds, confidence intervals, tests, ranking and readability added (Section 3.10)"],
      ["RQ2 Implicit relations", "Strong with large pre-training, but relations are not inspectable", "Small model with explicit, switchable cues; relation scores shown in the interface"],
      ["RQ2 Explicit relations", "Spatial heads [28], typed graphs [29] and TSS/SCP/VA [1] help on scene text", "Verse-aware TSS, SCP and VA in RhymeSLA; typed relation ranker in the application"],
      ["RQ3 Layout", "2-D position and appearance are strong signals; OCR-free models need large pre-training", "Box and colour inputs; known verse line used as a prior instead of being learnt"],
      ["RQ4 Learning", "Timely, connected feedback and dialogic prompts support young readers", "Short kid sentences, voice, adaptive prompts and pointing tasks"],
    ],
    { widths: [0.18, 0.41, 0.41], leftAll: true, size: 18 }
  ),
  para("Four gaps follow from this comparison:"),
  ...bullets([
    "Explicit context-relation modules have been tested on street scenes and documents, but not on verse-structured educational pages where the line of every word is known.",
    "TextVQA systems return short answers. None of the surveyed systems names the type of relation between two words, turns that relation into an explanation a child can follow, or shows the evidence in the interface.",
    "Picture-book pages mix text with illustrations; resolving a tap on a picture and relating it to words of the verse is outside the scope of scene-text VQA models.",
    "No small, licence-clean dataset combines rhyme pages, verse-line annotations, objects and question–answer pairs in a format that standard TextVQA tooling can read.",
  ]),
  h2("2.8 Summary"),
  para(
    "Reading-based VQA has moved from adding OCR to VQA models, through joint transformers, layout-aware and OCR-free pre-training, to explicit modelling of how text tokens relate in SaL and SLA. The review questions show which of these ideas suit a small, CPU-only system for children: explicit and typed relations, layout used as a prior, evaluation beyond a single accuracy figure, and feedback that is short, connected and sometimes interactive. Chapter 3 turns these conclusions into a method."
  ),
];

// ================================================================== CHAPTER 3
const rhymeRows = EXTRA.rhymes.map((r) => [
  r.title,
  String(r.lines),
  r.tokens_per_page.toFixed(0),
  r.objects.map((o) => (o.hint ? `${o.label} (${o.hint})` : o.label)).join(", "),
  String(r.qa),
]);
const ch3 = [
  ...chapter(3, "System Analysis and Methodology"),
  h2("3.1 Methodology Overview"),
  ...paras([
    "The work runs on two connected tracks. The **research track** builds the RhymeTextVQA dataset and trains RhymeSLA, a question-answering model with switchable relation modules, under a controlled ablation protocol. The **application track** serves the same pages in a web interface: it resolves each tap, ranks the related words with a learned relation model built on a rhyme hierarchy, chooses a teaching move and produces a spoken explanation. Both tracks read one SQLite database, so a page shown to a child is the same page used in training and evaluation. Algorithm 3.1 lists the full procedure; the rest of the chapter explains each step.",
  ]),
  ...listing("Algorithm 3.1", "End-to-end procedure followed in this project.", [
    "Input : 12 public-domain rhymes with licence records",
    "Output: trained ablations, ranker, web application, evaluation report",
    " 1  render 5 page variants per rhyme; store word boxes, line index, objects",
    " 2  generate template QA pairs; split by type 80/10/10        (Eq. 3.2)",
    " 3  for each ablation A in {none, tss, scp, va, tss_scp, full}:",
    " 4      for each seed in {42, 7, 123}:",
    " 5          train RhymeSLA_A with label-smoothed cross-entropy  (Eq. 3.12)",
    " 6          stop when val. accuracy >= 0.70 or after 60 epochs",
    " 7          evaluate best checkpoint on test: Acc, ANLS, per type",
    " 8  fit relation ranker on labelled rhyme pairs              (Eq. 3.22)",
    " 9  serve pages; for each tap run Algorithm 3.2",
    "10  compute statistics, ranking, readability and tap metrics (Section 3.10)",
  ]),
  para(
    "Figure 3.1 traces one dataset example through the network. Panel (a) is an actual page and question from RhymeTextVQA, and panels (b) and (c) mirror what research/sla/model.py does with them."
  ),
  ...figure("fig3_1_pipeline.png", "Figure 3.1", "How RhymeSLA processes an input. (a) One RhymeTextVQA page, its word boxes tinted by verse line, and a question from the dataset. (b) All three streams look up one shared embedding table, and each OCR word also receives its projected box and a 16 × 16 colour patch. (c) Attention among OCR words is biased by SCP and VA, TSS inserts context slots that know about verse lines, and the combined vector is mapped onto a fixed list of answers."),
  h2("3.2 Problem Formulation"),
  para(
    "A page is a triple *P* = (*I*, *T*, *O*). *I* is an RGB image of width *W* and height *H*. *T* = {*t*_{1}, …, *t*_{N}} are its word tokens, each *t*_{i} = (*w*_{i}, *b*_{i}, ℓ_{i}) with word *w*_{i}, box *b*_{i} = (*x*^{1}_{i}, *y*^{1}_{i}, *x*^{2}_{i}, *y*^{2}_{i}) and verse-line index ℓ_{i}. *O* = {*o*_{1}, …, *o*_{M}} are illustration objects, each with a label, a box, a category and an optional relation hint. Two tasks are defined on a page."
  ),
  para(
    "**Question answering (research track).** Given a question *q*, a model with parameters θ chooses an answer from a closed vocabulary *A* of 96 answers:"
  ),
  eq("â = argmax_{a ∈ A} p_{θ}(a | q, P)", "3.1"),
  para(
    "**Tap explanation (application track).** Given a tap at (*x*, *y*), the system must find the selected element *s*^{*} ∈ *T* ∪ *O* (Equation 3.14), rank the other elements by how meaningfully they relate to *s** (Equations 3.20–3.25), pick a teaching move (Table 3.6) and generate a short explanation. The two tasks share the page representation and the three relation cues, but are evaluated with different metrics (Section 3.10)."
  ),
  h2("3.3 Dataset Construction: RhymeTextVQA"),
  h3("3.3.1 Sources and Licensing"),
  para(
    "We picked twelve well-known rhymes whose copyright has expired: Baa Baa Black Sheep, Five Little Monkeys, Hey Diddle Diddle, Hickory Dickory Dock, Humpty Dumpty, Itsy Bitsy Spider, Jack and Jill, Little Miss Muffet, Mary Had a Little Lamb, Old MacDonald Had a Farm, Row Row Row Your Boat and Twinkle Twinkle Little Star. In the database, each rhyme is linked to a source name and to a licence record (Public Domain Mark 1.0). Since we draw every page ourselves, no artwork belonging to anyone else enters the training data. The complete words of all twelve are given in Appendix E."
  ),
  h3("3.3.2 Page Rendering"),
  para(
    "The page builder (research/dataset/build_pages.py) draws five visual variants of each rhyme on a 768 × 1024 canvas, 60 pages in all. A page has a coloured title strip, labelled placeholder shapes standing in for the illustrations, and the verse typeset one word at a time. Because the renderer decides where every word goes, it can write the exact box and verse-line index of each token to a layout file; these serve as OCR ground truth with confidence 1.0. Background and accent colours come from a hash of the variant identifier, so the variants of a rhyme differ in colour but not in text. Figure 3.2 shows six pages."
  ),
  para(
    "Looking at the output reveals two faults in the builder. It never wraps a long line, so the third line of Humpty Dumpty overflows the right margin and the word “men” is cut off in the picture, although its box is still in the database. And where a rhyme has four or five objects (Jack and Jill, Hey Diddle Diddle), the stand-in shapes overlap, which makes a tap close to an edge ambiguous."
  ),
  ...figure("fig3_2_dataset_pages.png", "Figure 3.2", "Six pages, each from a different rhyme, drawn by build_pages.py (title band trimmed). Pictures are stand-in shapes carrying labels, and the verse is placed one word at a time, which is how each word gets a precise box and line number.", 5.4),
  h3("3.3.3 Annotations"),
  ...bullets([
    "**OCR tokens:** each word has its text, a box (*x*_{1}, *y*_{1}, *x*_{2}, *y*_{2}), a confidence and a line_index. There are 1,325 in all, between 15 and 30 on a page, spread over 4.25 verse lines per page on average.",
    "**Objects:** the pictures contribute 165 objects drawn from 29 labels. An object has a box, one of four categories (animal, character, place, object) and a brief relation_hint, for example “has wool” or “holds wool”.",
    "**Question–answer pairs:** templates produce 1,405 pairs in three groups: 540 text questions on the title or the verse, 555 object questions on the pictures, and 310 relation questions on where an object is or what it does. Ten identical copies of the gold answer are stored with each question so that the usual soft-accuracy code works unchanged. So far no person has checked any pair, and the reviewed flag is 0 throughout.",
  ]),
  para("Table 3.1 gives the statistics of each rhyme and Table 3.2 every question template in research/dataset/annotate_qa.py."),
  ...table(
    "Table 3.1",
    "RhymeTextVQA figures for each rhyme, five pages apiece, listing every object with its hint.",
    ["Rhyme", "Lines", "Tokens / page", "Objects (relation hint)", "QA pairs"],
    rhymeRows,
    { widths: [0.22, 0.08, 0.12, 0.46, 0.12], size: 18 }
  ),
  ...table(
    "Table 3.2",
    "Templates used on each page, taken from research/dataset/annotate_qa.py.",
    ["Type", "Template", "Answer", "Per page"],
    [
      ["text", "What is the title of this rhyme? / Which nursery rhyme is this page from? / What rhyme are we reading? / Name this nursery rhyme. / What is the name of the poem on this page?", "rhyme title", "5"],
      ["text", "Which word begins the rhyme? / What is the first word of the rhyme? / What word starts the first line?", "first word", "3"],
      ["text", "What is the first word of the second line?", "first word of line 2", "1"],
      ["object", "What is drawn as object N in the picture?", "label of object N", "1 per object"],
      ["object", "Which picture label is '<label>'?", "the same label", "1 per object"],
      ["object", "Is the <label> an animal, a place, a person, or an object?", "category", "1 per object"],
      ["object", "What animal or thing is shown first in the picture?", "first object", "1"],
      ["relation", "Where is the <label> in the rhyme picture? / How is the <label> related in the picture?", "relation hint", "2 per object with a hint"],
    ],
    { widths: [0.11, 0.55, 0.18, 0.16], size: 18, leftAll: true, note: "Baa Baa Black Sheep has two objects, each with a hint, so a page yields 9 text, 7 object and 4 relation questions: 20 per page, or 100 across its five pages, as Table 3.1 shows." }
  ),
  h3("3.3.4 Export and Splits"),
  para(
    "Every question becomes one JSONL line, written by research/dataset/export_splits.py, holding the path of its page image, the OCR tokens, the objects and the answers. Within each answer type τ the lines are shuffled under seed 42 and divided into training, validation and test portions with sizes"
  ),
  eq("n^{train}_{τ} = ⌊0.8 n_{τ}⌋,   n^{val}_{τ} = max(1, ⌊0.1 n_{τ}⌋),   n^{test}_{τ} = n_{τ} − n^{train}_{τ} − n^{val}_{τ}", "3.2"),
  para(
    "which gives 1,124 training, 140 validation and 141 test records. Stratifying by type keeps every answer class represented in training, but because the cut is made at the level of questions, pages and templates are shared across splits. Section 6.3 measures what this costs."
  ),
  h2("3.4 The RhymeSLA Model"),
  h3("3.4.1 Input Encoding"),
  para(
    "Question words, OCR words and object labels all look up the same embedding table *E*, whose vectors have *d* = 256 entries. Take OCR token *i*: its word is *w*_{i}, its box divided by the page dimensions is *b*_{i}, and *p*_{i} is the 16 × 16 colour patch cut from the page around it. The token enters the network as"
  ),
  eq("x_{i} = E(w_{i}) + 0.25 · W_{b} b_{i} + 0.15 · W_{p} p_{i}", "3.3"),
  para(
    "where *W*_{b} and *W*_{p} are linear projections. Because the two scale factors are fixed and small, what the word is still outweighs where it is and how it looks, but both reach the model. The question is summarised by the mean of its word embeddings,"
  ),
  eq("q̄ = (1 / |q|) Σ_{j} E(q_{j})", "3.4"),
  para(
    "while object *j* is represented simply by *o*_{j} = *E*(label_{j}). Inputs are padded up to 64 OCR tokens and 16 objects, comfortably above the busiest RhymeTextVQA page (30 tokens, 5 objects)."
  ),
  h3("3.4.2 Spatial Circle Position (SCP)"),
  para("For each pair of OCR tokens, the Euclidean distance between box centres *c*_{i} and *c*_{j} in normalised page coordinates is mapped to one of *B* = 32 bins, and the bin indexes a learnt table Θ of size *B* × *H* that returns one bias per attention head *h*:"),
  eq("d_{ij} = ‖c_{i} − c_{j}‖_{2},   k_{ij} = min(⌊2(B − 1) · d_{ij}⌋, B − 1),   B^{SCP}_{ij,h} = Θ[k_{ij}, h]", "3.5"),
  para(
    "Every entry of Θ starts at zero; SCP therefore has no opinion at the first step and picks up only the distance preferences that reduce the loss."
  ),
  h3("3.4.3 Visual Align (VA)"),
  para(
    "For each crop, a 16-bin histogram *h*^{c} is computed per colour channel. The similarity of two tokens in channel *c* is"
  ),
  eq("s^{c}_{ij} = exp(− KL(h^{c}_{i} ‖ h^{c}_{j})),   c ∈ {R, G, B}", "3.6"),
  para("and two gates decide how much the red and blue channels count relative to green:"),
  eq("α = σ(s^{R} s^{G}),   β = σ(s^{B} s^{G}),   a_{ij} = ½(α s^{R} + β s^{B}) + ½(2 − α − β) s^{G}", "3.7"),
  para(
    "A linear layer maps the affinity *a*_{ij} to one bias per head, *B*^{VA}_{ij,h} = *u*_{h} *a*_{ij} + *v*_{h}."
  ),
  h3("3.4.4 Relation-Aware Attention"),
  para(
    "The SCP and VA biases are added to the scaled dot-product logits of a multi-head attention layer over the OCR features *X* = (*x*_{1}, …, *x*_{N}). With queries *Q*_{h}, keys *K*_{h} and values *V*_{h} of head width *d*_{h} = *d* / *H*,"
  ),
  eq("A_{h} = softmax( Q_{h} K_{h}^{T} / √d_{h} + B^{SCP}_{h} + B^{VA}_{h} ),   X ← X + [A_{1}V_{1} ‖ … ‖ A_{H}V_{H}] W^{O}", "3.8"),
  para(
    "Two words that are near each other, or printed alike, thus pass more information to one another. In an ablation without a given cue, that cue's bias is left out of the sum."
  ),
  h3("3.4.5 Verse-Line-Aware Text Semantic Separate (TSS)"),
  para(
    "From SLA we keep the trainable ⟨context⟩ vector *c* that follows each OCR token; what we add is knowledge of the verse layout. Define *s*_{i} as 1 if token *i* shares a verse line with token *i* − 1, and 0 if it does not. The slot placed after token *i*, and the resulting interleaved sequence, are then"
  ),
  eq("c_{i} = c + s_{i} · λ · x_{i},   X̃ = (x_{1}, c_{1}, x_{2}, c_{2}, …, x_{N}, c_{N})", "3.9"),
  para(
    "with λ a trainable number that starts at 0.5. Within a line, each slot borrows a share of the preceding word, binding the line together; where a new line begins, the slot is only a divider. Interleaving turns *N* positions into 2*N*, and the padding mask is duplicated in step. Figure 3.3 illustrates the module on the first two lines of *Baa, Baa, Black Sheep*, and Figure 3.4 shows the SCP and VA inputs for the same page."
  ),
  ...figure("fig3_2_tss.png", "Figure 3.3", "TSS with verse-line knowledge. A slot placed after a word that continues the same line (blue) inherits a trained share λ of that word’s vector, whereas a slot that opens the page or a fresh line (dashed) is a bare divider. Line numbers are read from the page layout."),
  ...figure("fig3_3_bias_maps.png", "Figure 3.4", "SCP and VA inputs for every pair among the 15 words of one page, produced by our own SCPModule and VAModule. (a) Distance classes: pairs within one verse line, seen as blocks along the diagonal, get small classes. (b) Colour similarity between the 16 × 16 patches; the generated pages print all verse in a single colour, so values remain between 0.42 and 1.00 and VA can tell few pairs apart. White rules separate the verse lines.", 5.6),
  h3("3.4.6 Fusion and Answer Prediction"),
  para(
    "The question attends separately over the OCR sequence (context slots included) and over the objects. For the OCR stream, with projections *W*_{q} and *W*_{c},"
  ),
  eq("γ_{i} = softmax_{i}( (W_{q} q̄)^{T} (W_{c} x̃_{i}) / √d ),   u = Σ_{i} γ_{i} x̃_{i}", "3.10"),
  para(
    "Repeating this pooling over the objects produces *v*. Alongside it, the question tokens, the OCR sequence and the objects are joined end to end, sent through a Transformer encoder of two layers (four heads, inner width 512, GELU) and averaged into *z*. Answers are then scored by"
  ),
  eq("h = [q̄ ; u ; v ; z],   p_{θ}(a | q, P) = softmax( W_{2} · GELU( W_{1} · LN(h) ) )_{a}", "3.11"),
  para(
    "where LN is layer normalisation and dropout of 0.2 is applied after the GELU. Table 3.3 sets the three cues and the object stream beside the original SLA modules and beside the inference-time cues of Section 3.6."
  ),
  ...table(
    "Table 3.3",
    "The form each cue takes in SLA, in our trained RhymeSLA, and in the live application.",
    ["Cue", "SLA [1]", "RhymeSLA (training)", "Tap2Explain app (inference)"],
    [
      ["TSS", "Learnable ⟨context⟩ separators between OCR tokens", "Separators plus verse-line prior c + s_{i}λx_{i} (Eq. 3.9)", "Same line 0.9, else 0.35 + 0.5 × Jaccard (Eq. 3.16); line and couplet features of the ranker"],
      ["SCP", "Relative distance coded into attention bias", "32 distance bins → per-head bias (Eq. 3.5)", "1 − centre distance / diagonal (Eq. 3.15); ranker feature"],
      ["VA", "Gated colour-histogram similarity", "Per-channel KL, gated, per-head bias (Eqs. 3.6–3.7)", "Correlation of 8×8×8 colour histograms (Eq. 3.17); ranker feature"],
      ["Objects", "Detector region features", "Label embeddings, question-guided pooling", "Object-first tap test (Eq. 3.14); label and relation hint in explanation"],
    ],
    { widths: [0.1, 0.25, 0.29, 0.36] }
  ),
  h3("3.4.7 Training Objective and Schedule"),
  para(
    "With the correct answer *a*^{*}, training minimises cross-entropy against a label-smoothed target [16] with ε = 0.05:"
  ),
  eq("L_{CE} = − Σ_{a ∈ A} ỹ_{a} log p_{θ}(a | q, P),   ỹ_{a} = (1 − ε) · I[a = a*] + ε / |A|", "3.12"),
  para(
    "where I[·] equals 1 if the bracketed condition is true and 0 if not. With only about a thousand training questions, spreading a little probability over the other answers stops the classifier from putting all its confidence on one class. Parameters are updated with AdamW [14] (weight decay 10^{−4}, batch size 32), and the learning rate follows a cosine schedule [15] from η_{0} = 3 × 10^{−3} over the *T*-epoch budget:"
  ),
  eq("η_{t} = ½ η_{0} (1 + cos(π t / T))", "3.13"),
  para(
    "Training stops early as soon as validation accuracy reaches 0.70, and the checkpoint with the best validation accuracy is kept. Section 6.1 discusses what this rule means for the comparison."
  ),
  h2("3.5 Tap Resolution"),
  para(
    "A tap is first mapped from screen to page coordinates. In kids mode, objects are tested before words, because a child who touches a drawing means the drawing even when a word is printed nearby. Writing *c*_{e} for the centre of element *e*, the selected element is"
  ),
  eq("s* = o if (x, y) ∈ box(o) for some o ∈ O;  else t if (x, y) ∈ b_{t} for some t ∈ T;  else argmin_{e ∈ T ∪ O} ‖(x, y) − c_{e}‖_{2}", "3.14"),
  para(
    "The nearest-centre fallback means that a tap between two words never returns nothing. Uploaded pages have no labelled objects; on those, a tap that misses every word box is treated as a tap on the picture, a 56 × 56-pixel region centred on the tap is sent to the explanation service, and the nearest words are kept as context. Section 6.7 measures how often Equation 3.14 picks the intended element when the finger lands off-centre."
  ),
  h2("3.6 Inference-Time Relation Cues"),
  para(
    "The application does not run the trained network. It computes training-free versions of the three cues (backend/services/relations.py), which are fast, deterministic and easy to show to a teacher. For a selected element *a* and a candidate *b* on a page with diagonal *D* = √(*W*² + *H*²):"
  ),
  eq("SCP(a, b) = max(0, 1 − ‖c_{a} − c_{b}‖_{2} / D)", "3.15"),
  eq("TSS(a, b) = 0.9 if ℓ_{a} = ℓ_{b};   0.35 + 0.5 · J(a, b) otherwise", "3.16"),
  eq("VA(a, b) = (ρ(h_{a}, h_{b}) + 1) / 2", "3.17"),
  para(
    "Here *J* measures the Jaccard overlap between the two lower-cased word sets, and ρ is the Pearson correlation between the regions' 8 × 8 × 8 colour histograms *h*_{a} and *h*_{b}, shifted into the range [0, 1]. Picture labels are added to the candidates as if they were words, but with no line index. Our first release ordered the candidates by one fixed weighted sum,"
  ),
  eq("score(a, b) = 0.40 · SCP + 0.35 · TSS + 0.25 · VA", "3.18"),
  para(
    `and we retain it as the baseline. For one genuine tap, on “${EXTRA.full_scoring.selected}” in the opening line of Baa Baa Black Sheep, Table 3.4 shows the score of every candidate as computed by the application’s functions. Its three line-mates lead because TSS awards each of them 0.90. “wool” is the closest word on the page (SCP ${EXTRA.full_scoring.rows.find((r) => r.text === "wool").SCP.toFixed(2)}) yet the default TSS of 0.35 pushes it down to fourth. The blend has no way of knowing that sheep and wool are genuinely connected whereas the two “baa” entries are largely repetition, nor can it state *which kind* of link joins a pair. Section 3.8 is a response to exactly these two gaps.`
  ),
  ...table(
    "Table 3.4",
    `Every one of the ${EXTRA.full_scoring.rows.length} candidates after “${EXTRA.full_scoring.selected}” is tapped on the first page of Baa Baa Black Sheep, ordered by the Equation 3.18 blend; the original interface displayed the first six.`,
    ["Rank", "Candidate", "Verse line", "SCP", "TSS", "VA", "Combined"],
    EXTRA.full_scoring.rows.map((r, i) => [
      String(i + 1),
      r.text,
      r.line === null || r.line === undefined ? "picture" : String(r.line + 1),
      r.SCP.toFixed(2),
      r.TSS.toFixed(2),
      r.VA.toFixed(2),
      r.combined.toFixed(3),
    ]),
    { widths: [0.1, 0.22, 0.14, 0.13, 0.13, 0.13, 0.15], size: 18, separators: [6] }
  ),
  h2("3.7 Rhyme Hierarchy"),
  para(
    "A rhyme is organised at four levels, and the application builds all four for the rhyme on screen (backend/services/rhyme_hierarchy.py). The **word** level stores, for each token, a child-level meaning, a part of speech, visual attributes and a rhyme key. The **line** level holds the verse lines *L*_{1}, …, *L*_{n}. The **couplet** level pairs them as *C*_{k} = (*L*_{2k−1}, *L*_{2k}) and records whether the two end words rhyme. The **rhyme** level collects repeated content words, characters, objects, actions and themes such as colour or counting."
  ),
  para(
    "The rhyme key κ(*w*) approximates the sound at the end of a word from its spelling. The word is lower-cased; “ph”, “ck”, “igh”, “ea” and “ai” are rewritten as “f”, “k”, “y”, “e” and “e”; a silent final *e* is dropped; doubled letters are collapsed; and the key is the last vowel group with any consonants after it. Thus κ(wall) = κ(fall) = “al”, κ(high) = κ(sky) = “y” and κ(bed) = κ(head) = “ed”. With *e*_{j} the last word of line *j*, two words form an end rhyme when"
  ),
  eq("r(a, b) = I[ κ(a) = κ(b), κ(a) non-empty, {a, b} = {e_{j}, e_{j+g}} for some j and g ∈ {1, 2} ]", "3.19"),
  para(
    "The gap *g* = 2 covers the common pattern in which lines 2 and 4 rhyme. Equation 3.19, together with indicators for “same line”, “same couplet” and “repeated word”, gives the ranker structural evidence that the flat cues of Section 3.6 lack."
  ),
  h2("3.8 Learned Relation Ranker"),
  h3("3.8.1 Pair Features"),
  para(
    "For a focus word *a* and a candidate *b*, the ranker (backend/services/relation_ranker.py) builds a 15-dimensional feature vector"
  ),
  eq("φ(a, b) = [ SCP, line, couplet, r, rep, VA, π_{1}, …, π_{9} ]^{T}", "3.20"),
  para(
    "where SCP and VA come from Equations 3.15 and 3.17; *line*, *couplet* and *rep* are the indicators of Section 3.7; *r* is Equation 3.19; and π_{1}, …, π_{9} are pattern flags that fire when the two words fill two different roles from small lexicons of colours, attributes, sounds, numbers, verbs, places, characters and objects (for example colour + thing, or character + place). The flags only describe the words; how much each one matters is learnt."
  ),
  h3("3.8.2 Softmax Relation Model"),
  para(
    "The ranker is a multinomial logistic regression over a set *R* of twelve outcomes: eleven relation types (object–attribute, object–colour, character–action, object–action, character–place, sound of, objects together, characters together, couplet rhyme, rhyme repetition, quantity) and “unrelated”. With one weight vector *w*_{r} and bias β_{r} per outcome,"
  ),
  eq("P(r | a, b) = exp(w_{r}^{T} φ + β_{r}) / Σ_{r′ ∈ R} exp(w_{r′}^{T} φ + β_{r′})", "3.21"),
  h3("3.8.3 Training"),
  para(
    "The model is fitted to *n* = 37 labelled pairs from ten rhymes, five of them deliberately unrelated words that sit close together on the page (for instance “sheep” and “sir”), so that nearness alone cannot be mistaken for a relation. To stop the fit from relying on distance, every training pair receives SCP = 0.9 when the two words share a line and 0.45 otherwise, and a neutral VA of 0.55. The objective is the mean negative log-likelihood with an L2 penalty μ = 0.001,"
  ),
  eq("J(W, β) = − (1/n) Σ_{i=1}^{n} log P(r_{i} | φ_{i}) + (μ/2) ‖W‖^{2}_{F}", "3.22"),
  para(
    "minimised by 700 steps of full-batch gradient descent with step size η = 0.85. With Φ the *n* × 15 feature matrix, *P* the matrix of predicted probabilities and *Y* the one-hot labels,"
  ),
  eq("W ← W − η [ (P − Y)^{T} Φ / n + μ W ],   β ← β − η (P − Y)^{T} 1 / n", "3.23"),
  para("Fitting takes a few milliseconds and runs once when the service starts."),
  h3("3.8.4 Decision Rule and Ranking Score"),
  para(
    "For a candidate pair the ranker reports the most likely type, its relatedness ρ and a decision:"
  ),
  eq("r̂ = argmax_{r} P(r | a, b),   ρ = 1 − P(unrelated | a, b),   related if r̂ ≠ unrelated, ρ ≥ 0.45 and P(r̂) ≥ 0.30", "3.24"),
  para("Candidates are sorted by"),
  eq("rank(a, b) = ρ · P(r̂ | a, b) · (1 if related, otherwise 0.25)", "3.25"),
  para(
    "so a confident typed relation outranks a pair that is merely close. If the most likely outcome is “unrelated” but SCP ≥ 0.6, the pair is reported as *spatial proximity*: near on the page but not meaningfully linked. Each relation is also given a level (line, couplet, rhyme or page) from the hierarchy. For the tap on “sheep” in Table 3.4, the ranker now returns wool (object–attribute, score 0.95), black (object–colour, 0.92) and baa (sound of, 0.91), the three links an adult reader would point out."
  ),
  h3("3.8.5 Child-Level Sentences"),
  para(
    "Every relation type has a fixed sentence pattern (Table 3.5) that avoids technical words. The thing being described is always the subject, whichever of the two words was tapped, so a tap on “black” and a tap on “sheep” both give “The sheep is black.”"
  ),
  ...table(
    "Table 3.5",
    "The sentence frame that rhyme_hierarchy.kid_sentence uses for every relation type.",
    ["Relation type", "Pattern", "Example"],
    [
      ["object–attribute", "The ⟨thing⟩ has ⟨attribute⟩.", "The sheep has wool."],
      ["object–colour", "The ⟨thing⟩ is ⟨colour⟩.", "The sheep is black."],
      ["character–action", "⟨Character⟩ ⟨action⟩.", "Cow jumped."],
      ["character–place", "⟨Character⟩ is at the ⟨place⟩.", "Humpty is at the wall."],
      ["sound of", "⟨Thing⟩ goes “⟨sound⟩”.", "Sheep goes “baa”."],
      ["objects together", "The ⟨thing⟩ is with the ⟨thing⟩.", "The dish is with the spoon."],
      ["characters together", "⟨A⟩ and ⟨B⟩ are together.", "Jack and Jill are together."],
      ["couplet rhyme", "⟨Word⟩ sounds like ⟨word⟩.", "Wall sounds like fall."],
      ["quantity", "⟨Number⟩ tells us how many ⟨things⟩.", "Three tells us how many bags."],
      ["rhyme repetition", "The rhyme says ⟨word⟩ again and again.", "The rhyme says baa again and again."],
    ],
    { widths: [0.22, 0.4, 0.38], leftAll: true, size: 18 }
  ),
  h2("3.9 Adaptive Teaching Move and Explanation Generation"),
  h3("3.9.1 Adaptive Policy"),
  para(
    "Following the dialogic-reading findings of Section 2.6, each tap does not simply repeat the same kind of answer. For every opened rhyme the service keeps a small state: the number of earlier taps *n*_{w} on each word *w* and the previously tapped word *w*_{prev}. Given the ranked links of the current word, with top partner *p*_{1}, the move is chosen by the first rule in Table 3.6 that applies, and after the explanation is shown the state is updated as *n*_{w} ← *n*_{w} + 1 and *w*_{prev} ← *w*."
  ),
  ...table(
    "Table 3.6",
    "Rules for picking the teaching move in backend/services/adaptive_policy.py, checked top to bottom.",
    ["Order", "Condition", "Move", "Example prompt"],
    [
      ["1", "w_{prev} = p_{1} and n_{w} = 0", "Comprehension question", "The sheep has wool. Can you find wool in the picture?"],
      ["2", "n_{w} = 0 and a couplet-rhyme link exists", "Rhyming sound", "Say wall. Now say fall. They sound the same at the end."],
      ["3", "n_{w} = 0 and a colour or attribute link exists", "Visual hint", "Look at the picture. The sheep has wool. The sheep is black."],
      ["4", "n_{w} = 0 and w is a noun, adjective, verb or number", "Vocabulary", "Sheep means a farm animal covered in wool."],
      ["5", "n_{w} = 0", "Direct answer", "One kid sentence or the couplet idea"],
      ["6", "n_{w} = 1", "Comprehension question", "As rule 1"],
      ["7", "n_{w} = 2", "Point and match", "Point to wool. It goes with the sheep."],
      ["8", "otherwise", "Simpler explanation", "Sheep means a farm animal covered in wool."],
    ],
    { widths: [0.08, 0.34, 0.2, 0.38], leftAll: true, size: 18 }
  ),
  h3("3.9.2 Explanation Generation and Voice"),
  para(
    "The explanation service builds a prompt for a child aged five to eight from the rhyme title, the full rhyme, the tapped word or object, the ranked links and the chosen move. The model is told to rewrite the idea in its own short, warm sentences, not to copy the template, and never to use words such as “relation” or “attribute”. Requests go to a hosted language model through an OpenAI-compatible chat-completions interface, with a 25-second deadline; a tap on an uploaded picture sends the cropped region to a vision-capable model. If the key is missing, the call fails or the deadline passes, the template sentence is returned, so the interface always shows an answer. The browser then reads the explanation aloud with the speech-synthesis interface, preferring a male English voice at rate 1.12 and pitch 0.96, a slightly slower rate (1.05) when a whole rhyme is read. Algorithm 3.2 summarises the path from tap to speech."
  ),
  ...listing("Algorithm 3.2", "Steps from a single kids-mode tap to the spoken explanation.", [
    "Input : page P = (I, T, O), rhyme text, tap (x, y), session state S",
    "Output: selection s*, ranked links, teaching move, spoken explanation",
    " 1  s* <- resolve tap with objects first, then words, then nearest (Eq. 3.14)",
    " 2  H  <- build word / line / couplet / rhyme hierarchy for the rhyme",
    " 3  for each other element b on the page:",
    " 4      phi <- features(s*, b, H, SCP, VA)                    (Eq. 3.20)",
    " 5      p   <- softmax(W phi + beta)                          (Eq. 3.21)",
    " 6      decide type, relatedness and rank(s*, b)             (Eqs. 3.24-3.25)",
    " 7  links <- related candidates sorted by rank, top 4",
    " 8  move  <- first matching rule of Table 3.6 given S and links",
    " 9  text  <- language model(prompt(s*, links, move)) within 25 s",
    "10           or the template sentence if unavailable",
    "11  update S; return s*, links, move, text; browser speaks text",
  ]),
  h2("3.10 Evaluation Metrics"),
  para(
    "Different parts of the system are judged by different yardsticks. Every figure below is produced by a script in the repository, from saved predictions, training logs or the very functions the application calls."
  ),
  h3("3.10.1 Answer Quality"),
  para("For a prediction *â* and ten reference answers *a*_{1}, …, *a*_{10}, soft VQA accuracy [9] is"),
  eq("Acc(â) = min(1, #{ j : â = a_{j} } / 3)", "3.26"),
  para(
    "after lower-casing and stripping punctuation. ANLS [4] gives graded credit through the normalised Levenshtein distance NL(*â*, *a*) = Lev(*â*, *a*) / max(|*â*|, |*a*|):"
  ),
  eq("ANLS = (1/N) Σ_{i=1}^{N} max_{j} s(â_{i}, a_{ij}),   s = 1 − NL if NL < 0.5, otherwise 0", "3.27"),
  para(
    "Accuracy is also reported per answer type τ ∈ {text, object, relation}, as the macro average over types and as the worst type:"
  ),
  eq("Acc_{macro} = (1/3) Σ_{τ} Acc_{τ},   Acc_{worst} = min_{τ} Acc_{τ}", "3.28"),
  h3("3.10.2 Variation Across Seeds"),
  para(
    "For the *n* = 3 seed results *x*_{1}, …, *x*_{n} of a configuration, the mean, sample standard deviation and 95% confidence interval are"
  ),
  eq("x̄ = (1/n) Σ_{k} x_{k},   s = √( Σ_{k} (x_{k} − x̄)² / (n − 1) ),   CI_{95} = x̄ ± t_{0.975, n−1} · s / √n", "3.29"),
  para(
    "with *t*_{0.975, 2} = 4.30. Stability is expressed as the coefficient of variation CV = *s* / *x̄*. To compare a configuration 1 with the baseline 0 that has no modules, we use Welch’s *t*-test [37], chosen because the two groups may spread differently,"
  ),
  eq("t = (x̄_{1} − x̄_{0}) / √( s_{1}² / n_{1} + s_{0}² / n_{0} )", "3.30"),
  para(
    "with Welch–Satterthwaite degrees of freedom, and by Cohen’s effect size [39] and the relative reduction in error *E* = 100 − Acc:"
  ),
  eq("d = (x̄_{1} − x̄_{0}) / √( (s_{1}² + s_{0}²) / 2 ),   RER = (E_{0} − E_{1}) / E_{0}", "3.31"),
  para(
    "Cohen’s customary reading treats |*d*| near 0.2, 0.5 and 0.8 as small, medium and large. Three seeds give a test very little power, so even a large *d* may come with a high *p*; for that reason we give both."
  ),
  h3("3.10.3 Relation Typing and Ranking"),
  para(
    "For relation type *r*, with true positives TP, false positives FP and false negatives FN,"
  ),
  eq("P_{r} = TP / (TP + FP),   R_{r} = TP / (TP + FN),   F1_{r} = 2 P_{r} R_{r} / (P_{r} + R_{r}),   macro-F1 = (1/|R|) Σ_{r} F1_{r}", "3.32"),
  para(
    "Cohen’s κ [38] corrects the raw agreement *p*_{o} between predicted and gold types for the agreement *p*_{e} that the label frequencies alone would produce:"
  ),
  eq("κ = (p_{o} − p_{e}) / (1 − p_{e})", "3.33"),
  para(
    "For ranking, each labelled focus word *q* is a query whose candidates are all other words of its rhyme passage. With rank_{q} the position of the first correct partner, rel_{i} ∈ {0, 1} the relevance of position *i*, and IDCG@*k* the best achievable DCG [36],"
  ),
  eq("MRR = (1/|Q|) Σ_{q} 1 / rank_{q},   P@1 = (1/|Q|) Σ_{q} I[rank_{q} = 1]", "3.34"),
  eq("nDCG@k = DCG@k / IDCG@k,   DCG@k = Σ_{i=1}^{k} rel_{i} / log_{2}(i + 1)", "3.35"),
  para(
    "Because the ranker is fitted to the same small labelled set, it is evaluated by leave-one-rhyme-out (LORO) cross-validation: for each of the ten rhymes, the model is refitted on the pairs of the other nine and tested on the held-out rhyme, so no test pair or rhyme is seen in training."
  ),
  h3("3.10.4 Readability and Tap Grounding"),
  para(
    "With *w* words, *s* sentences and *y* syllables in a set of explanations, the Flesch Reading Ease (FRE) and Flesch–Kincaid grade level (FKGL) [21] are"
  ),
  eq("FRE = 206.835 − 1.015 (w / s) − 84.6 (y / w),   FKGL = 0.39 (w / s) + 11.8 (y / w) − 15.59", "3.36"),
  para(
    "A larger FRE signals simpler text, and an FKGL under 1 puts the text below the level of an ordinary first-grade reader. The share of sentences that contain a technical term (relation, attribute, object, character, couplet, proximity, quantity, colour) is reported as the jargon rate. Tap grounding is measured by sending simulated taps to Equation 3.14: for every word and object *e*, ten taps are drawn around its centre with Gaussian finger noise of standard deviation σ, and the grounding accuracy is"
  ),
  eq("G_{σ} = (1/|S|) Σ_{(e, x, y) ∈ S} I[ s*(x, y) = e ],   (x, y) = c_{e} + ε,   ε ~ N(0, σ² I)", "3.37"),
  h2("3.11 Requirements"),
  h3("3.11.1 Functional Requirements"),
  ...bullets([
    "FR1: A user can hand the system a photograph or a PDF and get back every word with its box; the PDF text layer is preferred, and EasyOCR is used when there is none.",
    "FR2: The rhyme library can be listed, and any annotated rhyme opens as a document of several pages.",
    "FR3: A tap lands on a picture object, on a word, or, if it hits neither, on whichever of the two is closest.",
    "FR4: For the selected item, the system orders its neighbours, gives each pair a relation type and exposes the individual cue scores.",
    "FR5: One teaching move is picked, a short sentence for a child is written and spoken, and a stored template takes over if the language model cannot answer.",
    "FR6: The six ablations can be retrained and re-scored from the exported JSONL files with the same result each time.",
  ]),
  h3("3.11.2 Non-Functional Requirements"),
  ...bullets([
    "NFR1: Nothing in the demonstration or the training needs a GPU; an ordinary laptop processor is enough.",
    "NFR2: The child always receives an explanation, and the wait has a fixed upper limit.",
    "NFR3: The experiment code can be changed without touching the code that serves taps, and the reverse.",
    "NFR4: Each rhyme records its licence, and the only learner information kept is a tap count that is discarded when the session ends.",
  ]),
  h2("3.12 Feasibility"),
  para(
    "**Technical:** all libraries are free and open source, the network has roughly 2.3 million weights, and one ablation finishes training on the CPU within minutes (Section 5.7). **Operational:** everything runs on the reader's own machine, and when the network is down kids mode still answers from its templates. **Economic:** a hosted language model is the single component that may cost money, and it is optional. **Schedule:** one member owned the dataset, one the model and one the application, and the JSONL export was the agreed hand-over point between them."
  ),
];

// ================================================================== CHAPTER 4
const ch4 = [
  ...chapter(4, "System Design"),
  h2("4.1 Architecture"),
  para(
    "Figure 4.1 shows the four tiers of Tap2Explain. At the top sits a React page running in the browser, which draws the book and catches clicks. Below it, a FastAPI process on the same machine answers REST calls. That process delegates to a set of domain services (documents, rhymes, relation scoring and explanations), and those services read and write a data tier made of one SQLite file, the rendered page images and the exported splits. The research scripts live beside this stack rather than inside it: they fill the same data tier, but no web request ever starts them. Everything in this chapter refers to the browser application; the machine it was run on, and an optional iOS front end that talks to the same service, are described in Section 5.1."
  ),
  ...figure("fig4_1_architecture.png", "Figure 4.1", "Architecture of Tap2Explain: the browser page, the FastAPI service, its domain services and the data tier, with the offline research scripts that build the dataset and the checkpoints shown alongside."),
  h2("4.2 Use Case Model"),
  para(
    "Figure 4.2 has three actors. The child picks a rhyme book, touches words or pictures and listens to what comes back. The teacher can do all of that in front of a class and, in addition, can load a photograph or a PDF in the general document mode. The researcher never touches the web page; that actor builds the dataset, trains the ablations and scores the checkpoints. Every interaction by a child or a teacher includes two use cases, resolving and scoring the tap and producing the explanation, and the offline template is an extension of the second that applies whenever the language model is unreachable. The principal use cases are written out in Table 4.1."
  ),
  ...figure("fig4_usecase.png", "Figure 4.2", "Use cases of Tap2Explain in UML, with the child, teacher and researcher actors.", 5.6),
  ...table(
    "Table 4.1",
    "Main use cases in detail.",
    ["Use case", "Actor", "Main flow", "Outcome"],
    [
      ["Open a rhyme book", "Child, teacher", "Enable kids mode, choose a title in the sidebar; client calls POST /api/rhymes/{id}/open", "First page shown with word and picture overlays"],
      ["Tap a word or picture", "Child, teacher", "Click the page; client scales the point to page pixels and calls POST /api/context", "Selection highlighted; six ranked neighbours with scores"],
      ["Read the explanation", "Child", "Client calls POST /api/explain with the same tap", "Two to four child-friendly sentences or the offline template"],
      ["Upload a document", "Teacher", "Kids mode off, Add document, choose a JPG, PNG or PDF", "Pages rendered; words from EasyOCR or the PDF text layer"],
      ["Build RhymeTextVQA", "Researcher", "python research/build_dataset.py", "Database, 60 pages and JSONL splits"],
      ["Train and evaluate", "Researcher", "train.py with ablation names and a seed; eval.py on a checkpoint", "Checkpoints and metric files per ablation"],
    ],
    { widths: [0.2, 0.14, 0.4, 0.26], size: 18, leftAll: true }
  ),
  h2("4.3 Module Decomposition"),
  ...bullets([
    "**DocumentStore and OCRService:** keep each uploaded file, turn PDF pages into images, read words straight from a PDF that already carries text, and otherwise hand the page to EasyOCR [20].",
    "**RhymeStore:** pulls rhymes, their pages, word tokens and picture objects out of the RhymeTextVQA database, and presents a chosen rhyme to kids mode as one multi-page document.",
    "**Relations:** contains find_tap_target, one scoring function each for SCP, TSS and VA, and score_relations, which hands back the six best neighbours.",
    "**Explain:** writes the prompt for a word tap or a picture tap, calls the explanation service under a deadline, and holds the fallback templates.",
    "**Research stack:** the dataset scripts, the three relation modules (TSSModule, SCPModule, VAModule), RhymeSLAModel itself, and the training, evaluation and metric code.",
  ]),
  para(
    "The research classes appear in Figure 4.3. A RhymeSLAModel object holds the relation-aware attention layer in every configuration, and it holds a TSS, SCP or VA module only when the matching switch is on, never more than one of each. The dataset class reads JSONL rows, pads them into tensors and looks up each answer's class index in the answer vocabulary. The training and evaluation scripts take an ablation name, build the corresponding model and pass its outputs to the metric functions."
  ),
  ...figure("fig4_class.png", "Figure 4.3", "Classes of the model code in research/sla, drawn in UML. A filled diamond marks ownership and a dashed arrow marks a dependency."),
  h2("4.4 Data Model"),
  para(
    "Six tables make up the schema in research/schema.sql (Figure 4.4). One licence row can apply to several rhymes, one rhyme spans several pages, and a page is the parent of its word tokens, its picture objects and its question–answer pairs, all of which disappear if the page is deleted. Two columns carry the rhyme-specific information: the token table stores which verse line a word sits on, and the object table stores a short relation hint such as “has wool”."
  ),
  ...figure("fig4_3_schema.png", "Figure 4.4", "Tables of the RhymeTextVQA database. TSS relies on line_index, while picture explanations draw on relation_hint and on each object’s category."),
  h2("4.5 Tap Processing Flow"),
  para(
    "The path of a single kids-mode tap is drawn in Figure 4.5. First the browser rescales the click so that it is expressed in the pixels of the original page. On the server, picture boxes are checked before word boxes, since small children tend to reach for the drawing; if the point is inside neither, the closer centre wins. Every remaining word and picture label is then scored against the selection, the six highest are sent back, and the explanation is fetched by a second request. Uploaded documents take a shorter route in which the six OCR boxes nearest to the tap are returned by distance alone."
  ),
  ...figure("fig4_2_tap_flow.png", "Figure 4.5", "How kids mode decides what was tapped and scores its neighbours, following the code in backend/main.py and backend/services/relations.py."),
  para(
    "Figure 4.6 redraws that tap as messages over time. Both requests from the browser carry an identical body. Rather than relying on anything the browser remembers, the explain endpoint works out the selection a second time, so neither endpoint has to keep the selection between calls. The choice to fall back is made in main.py: any failure raised by the explanation service is caught there, and the template sentence is returned in its place."
  ),
  ...figure("fig4_sequence.png", "Figure 4.6", "Messages exchanged for a single kids-mode tap, from click to explanation, with the fallback branch, as a UML sequence diagram.", 5.6),
  h2("4.6 Dataset and Training Workflow"),
  para(
    "The offline side is summarised in Figure 4.7. In the dataset branch, rhyme texts are loaded, pages are drawn, word boxes are taken from the known layout by default (or from EasyOCR on request), template questions are written and the splits are saved. In the training branch, the ablation name decides which model is built; after every epoch the model is checked on the validation split and the best checkpoint so far is kept, and training ends once validation accuracy is 0.70 or the sixtieth epoch is over. Only that best checkpoint is scored on the test split. This branch was run eighteen times, once for each of the six ablations under each of the three seeds."
  ),
  ...figure("fig4_activity.png", "Figure 4.7", "Building the dataset, then training and evaluating, shown as a UML activity diagram."),
  h2("4.7 Interface Contracts"),
  para(
    "The service offers the REST endpoints in Table 4.2. The fields that travel in a tap request, and in the replies to it, are given in Table 4.3."
  ),
  ...table(
    "Table 4.2",
    "Endpoints offered by the FastAPI service.",
    ["Method", "Path", "Purpose"],
    [
      ["POST", "/api/document", "Upload an image or PDF; returns the document with its pages and words"],
      ["GET", "/api/document/{id}/page/{n}", "Serve the rendered page image"],
      ["GET", "/api/rhymes", "List rhyme books with page counts"],
      ["POST", "/api/rhymes/{id}/open", "Load an annotated rhyme as a document in kids mode"],
      ["POST", "/api/context", "Resolve a tap and return the selection, ranked neighbours and relation scores"],
      ["POST", "/api/explain", "Resolve a tap and return an explanation (model or offline template)"],
    ],
    { widths: [0.1, 0.33, 0.57], leftAll: true }
  ),
  ...table(
    "Table 4.3",
    "Fields of the requests and replies defined in backend/models/schemas.py.",
    ["Schema", "Field", "Type", "Meaning"],
    [
      ["ContextRequest", "document_id", "string", "Id returned by upload or rhyme open"],
      ["", "page", "int (default 0)", "Zero-based page number"],
      ["", "x, y", "int", "Tap position in page pixels"],
      ["", "mode", "default | rhyme_kids", "Selects the simple or the relation-scoring path"],
      ["ContextResponse", "selected_text, selected_type", "string, text | object", "What the tap resolved to"],
      ["", "bbox", "four [x, y] points", "Outline of the selection"],
      ["", "context", "list of OCR items", "Six neighbours, each with relations [{code, score}] and combined score"],
      ["", "relations", "list", "Flattened {neighbor, code, score} triples for drawing"],
      ["", "object_meta", "object or null", "Label, attributes and relation hint for a picture tap"],
      ["ExplainResponse", "selected_text, selected_type, context", "as above", "Echo of the resolved tap"],
      ["", "explanation", "string", "Model text or offline template"],
    ],
    { widths: [0.2, 0.28, 0.2, 0.32], size: 18, leftAll: true, separators: [4, 9] }
  ),
  h2("4.8 Design Decisions"),
  ...bullets([
    "**No neural checkpoint in the serving path.** SCP, TSS and VA are closed-form rules, so a teacher can see why each score has its value, and the small softmax ranker of Section 3.8 is fitted from the labelled pairs in well under a second when the service starts; RhymeSLA itself is judged offline only.",
    "**Pictures are hit-tested first.** Children usually point at the drawing before the print, and a picture selection brings its relation hint into the explanation.",
    "**Failure stays invisible to the child.** A hard deadline and a stored template stand behind every explanation, so no error message ever reaches the screen.",
    "**A single database.** The web service and the training scripts open the same SQLite file, which keeps the pages on screen, their annotations and the training data identical.",
  ]),
];

// ================================================================== CHAPTER 5
const T = EXTRA.timing;
const LAT = EXTRA.latency;
const msf = (x) => (x < 10 ? x.toFixed(1) : x.toFixed(0));
const ch5 = [
  ...chapter(5, "Implementation"),
  h2("5.1 Technology Stack"),
  para(
    "Tap2Explain is used through a web browser. The child or the teacher loads the React page on a desktop or laptop, and every tap travels to a FastAPI process on that same computer. Building the dataset and training the model are separate Python scripts run by hand; the web service never starts them. A Flutter client for iOS, stored under mobile/, speaks the same REST API, but none of the screenshots or measurements in this report came from it."
  ),
  para(
    "One machine was used for coding, training and timing: an Apple M3 laptop with eight CPU cores, 16 GB of shared memory and macOS 26.5.1, and no separate graphics card. Section 5.7 timings were recorded with four threads. Table 5.1 gives the hardware together with each software layer and the version that was installed."
  ),
  ...table(
    "Table 5.1",
    "Machine and software on which Tap2Explain was built and timed.",
    ["Layer", "Tools", "Role in the project"],
    [
      ["Hardware", "Apple M3, 8 cores, 16 GB, macOS 26.5.1", "CPU-only laptop for training, the web service and all measurements"],
      ["Runtimes", "Python 3.11.13, Node.js 24.10", "Research scripts, backend and the web client"],
      ["Web client", "React 18.3 [23], Vite 5.4", "Browser interface: kids mode, overlays, relation chips and the explanation panel"],
      ["Service", "FastAPI 0.143, Uvicorn [22]", "REST endpoints and document lifecycle"],
      ["Text extraction", "EasyOCR [20], PyMuPDF 1.28 [24], Pillow 12.3, OpenCV 5.0", "Words and boxes from images and PDFs; colour histograms"],
      ["Explanation", "Explanation service", "Child-friendly wording, with a local template when the API is unavailable"],
      ["Research", "PyTorch 2.14.1 [17], SQLite, JSONL", "Dataset storage, RhymeSLA training and evaluation"],
      ["Optional client", "Flutter iOS application", "Same API as the web client; not part of the reported measurements"],
    ],
    { widths: [0.18, 0.4, 0.42], leftAll: true }
  ),
  h2("5.2 Dataset Pipeline"),
  para(
    "A single command, research/build_dataset.py, drives every dataset step in order. It sets up the schema; loads the rhyme texts and their licence rows (ingest_rhymes.py, public_rhymes.py); draws the pages (build_pages.py); stores the known word positions as OCR tokens (annotate_auto.py); writes the question–answer pairs (annotate_qa.py); and saves the JSONL splits (export_splits.py). Passing ‑‑use‑easyocr swaps the known positions for real EasyOCR output, which is how recognition noise can be studied later. Human checking of the generated pairs follows research/dataset/review_checklist.md. The code behind the object and relation questions of Table 3.2 is reproduced in Listing 5.1."
  ),
  ...listing("Listing 5.1", "Templates for object and relation questions, shortened from research/dataset/annotate_qa.py.", [
    "for oi, obj in enumerate(objects):",
    "    label = obj[\"label\"]",
    "    category = obj.get(\"category\", \"object\")",
    "    cat_answer = \"person\" if category == \"character\" else category",
    "    pairs.extend([",
    "        _pair(f\"qa_{page_id}_obj{oi}_a\",",
    "              f\"What is drawn as object {oi + 1} in the picture?\", label, \"object\"),",
    "        _pair(f\"qa_{page_id}_obj{oi}_b\",",
    "              f\"Which picture label is '{label}'?\", label, \"object\"),",
    "        _pair(f\"qa_{page_id}_obj{oi}_c\",",
    "              f\"Is the {label} an animal, a place, a person, or an object?\",",
    "              cat_answer, \"object\"),",
    "    ])",
    "    if obj.get(\"relation_hint\"):",
    "        hint = obj[\"relation_hint\"]",
    "        pairs.extend([",
    "            _pair(f\"qa_{page_id}_rel{oi}_a\",",
    "                  f\"Where is the {label} in the rhyme picture?\", hint, \"relation\"),",
    "            _pair(f\"qa_{page_id}_rel{oi}_b\",",
    "                  f\"How is the {label} related in the picture?\", hint, \"relation\"),",
    "        ])",
  ]),
  h2("5.3 Model and Training"),
  para(
    "For each JSONL row, research/sla/data.py splits the question into tokens, pads the word and object lists to a fixed length, divides every box by the page width and height, and cuts a 16 × 16 image patch around each word. The three relation modules and the relation-aware attention layer are defined in modules.py, and model.py puts them together as RhymeSLAModel, controlled by three on/off flags. The verse-line prior of Equation 3.9 appears in Listing 5.2, and the distance bins of Equation 3.5 in Listing 5.3."
  ),
  ...listing("Listing 5.2", "TSS with the verse-line prior: TSSModule.forward in research/sla/modules.py.", [
    "b, n, d = ocr_feats.shape",
    "ctx = self.context_embed.view(1, 1, d).expand(b, n, d)",
    "if line_index is not None:",
    "    # Same-line neighbors get a small additive boost on the context token.",
    "    same = torch.zeros(b, n, device=ocr_feats.device)",
    "    same[:, 1:] = (line_index[:, 1:] == line_index[:, :-1]).float()",
    "    ctx = ctx + same.unsqueeze(-1) * self.line_bias * ocr_feats",
    "# Interleave token, context, token, context, ...",
    "stacked = torch.stack([ocr_feats, ctx], dim=2)  # [B, N, 2, D]",
    "return stacked.reshape(b, n * 2, d)",
  ]),
  ...listing("Listing 5.3", "Distance classes and head-wise bias of SCPModule, research/sla/modules.py.", [
    "def relative_bins(self, boxes):",
    "    centers = self._centers(boxes)",
    "    dist = torch.cdist(centers, centers, p=2)  # [B, N, N]",
    "    scaled = (dist * 2 * (self.num_bins - 1)).clamp(0, self.num_bins - 1).long()",
    "    return scaled",
    "",
    "def attention_bias(self, boxes):",
    "    bins = self.relative_bins(boxes)",
    "    emb = self.distance_embed(bins)  # [B, N, N, H]",
    "    return emb.permute(0, 3, 1, 2)",
  ]),
  para(
    "Every ablation was trained by train.py with the settings of Table 5.2. The script saves whichever checkpoint has scored highest on validation so far and halts once validation accuracy meets the target. eval.py then computes VQA accuracy and ANLS for a checkpoint on the chosen split."
  ),
  ...table(
    "Table 5.2",
    "Settings shared by all ablations and seeds.",
    ["Setting", "Value"],
    [
      ["Model width / heads / encoder layers", "256 / 4 / 2 (feed-forward 512, GELU)"],
      ["Parameters", `${(T.none.params / 1e6).toFixed(2)} million (none) to ${(T.full.params / 1e6).toFixed(2)} million (full)`],
      ["Optimiser", "AdamW [14], learning rate 3 × 10^{−3}, weight decay 10^{−4}"],
      ["Schedule", "Cosine annealing over the epoch budget [15]"],
      ["Loss", "Cross-entropy with label smoothing 0.05 [16]"],
      ["Batch size / gradient clipping", "32 / 1.0"],
      ["Epoch budget / early stopping", "60 / stop when validation VQA accuracy ≥ 0.70"],
      ["Random seeds", SEEDS],
      ["Hardware / framework", "Apple M3 CPU, 16 GB, macOS 26.5.1, 4 threads, no GPU / PyTorch 2.14.1"],
    ],
    { widths: [0.42, 0.58], leftAll: true }
  ),
  h2("5.4 Backend"),
  para(
    "The services are connected in backend/main.py, which also allows the local development page to make cross-origin calls. The shapes of requests and replies (Table 4.3) are Pydantic classes in backend/models/schemas.py. Pillow opens each page image, and the pixels are turned into an array so that VA can build its colour histograms. The explanation service takes its key and its deadlines from environment variables (25 seconds unless changed, for both modes) and runs each language-model call on a worker thread that is abandoned when the deadline passes. Listing 5.4 gives the run-time TSS rule together with the fixed blend of Equation 3.18, which now serves only as the baseline for the learned ranker of Section 3.8. Listing 5.5 shows the code that makes sure the explain endpoint always replies."
  ),
  ...listing("Listing 5.4", "Run-time TSS rule and the weighted sum of cues, shortened from backend/services/relations.py.", [
    "def tss_score(a: dict, b: dict) -> float:",
    "    \"\"\"Semantic adjacency prior: same line / shared lexical neighborhood.\"\"\"",
    "    la, lb = a.get(\"line_index\"), b.get(\"line_index\")",
    "    if la is not None and lb is not None and la == lb:",
    "        return 0.9",
    "    ta = set(a.get(\"text\", \"\").lower().split())",
    "    tb = set(b.get(\"text\", \"\").lower().split())",
    "    if not ta or not tb:",
    "        return 0.2",
    "    overlap = len(ta & tb) / len(ta | tb)",
    "    return 0.35 + 0.5 * overlap",
    "",
    "# inside score_relations(): one entry per candidate neighbour",
    "scp = scp_score(selected[\"bbox\"], item[\"bbox\"], diag)",
    "tss = tss_score(selected, item)",
    "va = va_score(image, selected[\"bbox\"], item[\"bbox\"])",
    "combined = 0.4 * scp + 0.35 * tss + 0.25 * va",
  ]),
  ...listing("Listing 5.5", "How backend/main.py always returns an explanation, falling back offline (shortened).", [
    "try:",
    "    if request.mode == \"rhyme_kids\":",
    "        explanation = generate_rhyme_kids_explanation(...)",
    "    else:",
    "        explanation = generate_explanation(...)",
    "except (ExplanationServiceUnavailable, Exception):",
    "    # Never block the UI - always return a usable local explanation.",
    "    if request.mode == \"rhyme_kids\":",
    "        explanation = fallback_rhyme_kids_explanation(",
    "            selected_text=selected_text, selected_type=selected_type,",
    "            object_meta=object_meta, rhyme_title=page.get(\"rhyme_title\"))",
    "    else:",
    "        explanation = fallback_text_explanation(selected_text, context)",
  ]),
  h2("5.5 Frontend"),
  para(
    "State that the whole page needs (which document, which page, what is selected) is held in App.jsx. Sidebar.jsx carries the kids-mode switch and the list of rhyme books. ImageStage.jsx paints the page and lays an SVG on top of it with the word boxes, dashed picture boxes and the lines joining a selection to its neighbours. The picture on screen is shrunk or stretched to fit the window, so each click is mapped back to the page's own pixel grid before it leaves the browser (Listing 5.6). ContextPanel.jsx prints the six neighbours, each with its SCP, TSS and VA values as percentages, and the explanation underneath. Figure 5.1 is a screenshot taken right after the word “sheep” was tapped in kids mode."
  ),
  ...listing("Listing 5.6", "Mapping a click onto page pixels in frontend/src/components/ImageStage.jsx.", [
    "const handleClick = (event) => {",
    "  if (!naturalSize || isBusy) return;",
    "  const rect = event.currentTarget.getBoundingClientRect();",
    "  const scaleX = naturalSize.width / rect.width;",
    "  const scaleY = naturalSize.height / rect.height;",
    "  const x = (event.clientX - rect.left) * scaleX;",
    "  const y = (event.clientY - rect.top) * scaleY;",
    "  onImageClick(x, y);",
    "};",
  ]),
  ...figure("fig5_1_ui_word_tap.png", "Figure 5.1", "Screenshot of kids mode just after “sheep” was tapped on the first page of Baa Baa Black Sheep. Words sharing its line get TSS 90, and since no key was set the explanation is the offline template."),
  para(
    `Switching kids mode off turns the same screen into a reader for any photograph or PDF. For Figure 5.2 a rhyme page was uploaded as an ordinary PNG. EasyOCR found 13 text regions; some of them hold whole phrases rather than single words (“Humpty Dumpty sat on”), and one word came out as “Couldn'tt”. Here the panel shows the six boxes closest to the tap and leaves out TSS and VA. Its heading is simply “Explanation”, and the offline template fills it whenever the explanation service cannot be reached.`
  ),
  ...figure("fig_ui_document.png", "Figure 5.2", "Screenshot of the general document mode with humpty_dumpty_0.png uploaded as a picture and its first line tapped. EasyOCR returns boxes around phrases and makes one reading mistake, in contrast to the exact word boxes used by kids mode."),
  h2("5.6 Testing and Verification"),
  para("The checks run against the final web build are recorded in Table 5.3. They start at the dataset export, pass through tap handling and the offline explanation, and end with a second training run."),
  ...table(
    "Table 5.3",
    "Checks run against the finished build.",
    ["Test", "Procedure", "Observed result"],
    [
      ["Dataset export", "Run build_dataset.py; count JSONL lines", "1,124 / 140 / 141 records; 60 pages; 1,325 tokens"],
      ["Service health", "GET /health, GET /api/rhymes", "status ok; 12 rhymes with 5 pages each"],
      ["Open rhyme", "POST /api/rhymes/baa_baa_black_sheep/open", "Document id returned; 5 pages with tokens and objects"],
      ["Word tap", "Kids mode, tap “sheep” (page 1)", "Selection “sheep”; 6 neighbours; same-line words TSS 0.90"],
      ["Picture tap", "Kids mode, tap the sheep illustration", "Selection type object; hint “has wool” used in explanation"],
      ["Crowded page", "Kids mode, tap the cow on Hey Diddle Diddle", "Object “cow” selected despite overlapping shapes"],
      ["Offline fallback", "Run with no explanation API key", "Template explanation returned; no error shown"],
      ["Document upload", "Upload humpty_dumpty_0.png in document mode", "13 EasyOCR boxes; tap returns 6 nearest boxes"],
      ["Coordinate scaling", "Tap at known page coordinates via the browser", "Intended word or object resolved in all four scripted taps"],
      ["Training", `Six ablations × ${NSEED} seeds`, `${6 * NSEED} checkpoints with validation and test metrics`],
      ["Reproduction", "Re-run the reported none/full configuration", "Different epoch histories on re-run; see Section 6.2"],
    ],
    { widths: [0.18, 0.4, 0.42], leftAll: true, size: 19 }
  ),
  h2("5.7 Performance"),
  para(
    `Table 5.4 gives timings taken on the laptop of Table 5.1 with ${T.threads} CPU threads and no GPU. A kids-mode tap is answered in milliseconds, far faster than a child can notice. Uploading a fresh image is the slow case, because EasyOCR then runs on the processor. Training sees all 1,124 questions in roughly thirty seconds per epoch, and with early stopping one ablation is done in two to five minutes.`
  ),
  ...table(
    "Table 5.4",
    "Response times and training cost on the local backend; each endpoint was called 30 times unless noted.",
    ["Operation", "Median", "95th percentile"],
    [
      ["GET /api/rhymes", `${msf(LAT.rhymes_list.median_ms)} ms`, `${msf(LAT.rhymes_list.p95_ms)} ms`],
      ["POST /api/context, kids mode, word tap", `${msf(LAT.context_kids_word.median_ms)} ms`, `${msf(LAT.context_kids_word.p95_ms)} ms`],
      ["POST /api/context, kids mode, picture tap", `${msf(LAT.context_kids_picture.median_ms)} ms`, `${msf(LAT.context_kids_picture.p95_ms)} ms`],
      ["POST /api/explain, offline template", `${msf(LAT.explain_kids_offline.median_ms)} ms`, `${msf(LAT.explain_kids_offline.p95_ms)} ms`],
      [`POST /api/explain, hosted language model (${LIVE.n} word taps)`, `${(LIVE.median_ms / 1000).toFixed(2)} s`, `${(LIVE.p95_ms / 1000).toFixed(2)} s`],
      ["POST /api/context, document mode", `${msf(LAT.context_document.median_ms)} ms`, `${msf(LAT.context_document.p95_ms)} ms`],
      ["POST /api/document, one PNG page with EasyOCR (3 uploads)", `${(LAT.upload_image_easyocr.median_ms / 1000).toFixed(1)} s`, "–"],
      ["Training epoch, none (1,124 questions, batch 32)", `${T.none.epoch_s.toFixed(1)} s`, "–"],
      ["Training epoch, full", `${T.full.epoch_s.toFixed(1)} s`, "–"],
      ["Inference per test question, none / full (batch 4)", `${T.none.per_question_ms.toFixed(1)} / ${T.full.per_question_ms.toFixed(1)} ms`, "–"],
    ],
    { widths: [0.56, 0.2, 0.24], leftAll: true, note: "The hosted-model path was measured over the network with a key configured; its deadline is 25 s." }
  ),
  h2("5.8 Reproducing the Work"),
  ...code([
    "python research/build_dataset.py",
    "python research/sla/train.py --ablations none tss scp va tss_scp full --seed 42",
    "python research/sla/eval.py --checkpoint research/checkpoints/full_best.pt --split test",
    "cd backend && uvicorn main:app --host 127.0.0.1 --port 8000",
    "cd frontend && npm install && npm run dev",
  ]),
];

// ================================================================== CHAPTER 6
const fmt1 = (x) => x.toFixed(1);
const SAMPLES = EXTRA.samples;
const nOk = (k) => SAMPLES.filter((s) => s[`${k}_ok`]).length;
const onlyFull = SAMPLES.filter((s) => s.full_ok && !s.none_ok).length;
const onlyNone = SAMPLES.filter((s) => s.none_ok && !s.full_ok).length;
const bothWrong = SAMPLES.filter((s) => !s.none_ok && !s.full_ok).length;
const pick = (rhyme, q) => SAMPLES.find((s) => s.rhyme === rhyme && s.question === q);
const errorRows = [
  ["Little Miss Muffet", "Which picture label is 'spider'?"],
  ["Hey Diddle Diddle", "Which picture label is 'cat'?"],
  ["Humpty Dumpty", "What is drawn as object 2 in the picture?"],
  ["Jack and Jill", "What is drawn as object 3 in the picture?"],
  ["Mary Had a Little Lamb", "Is the girl an animal, a place, a person, or an object?"],
  ["Itsy Bitsy Spider", "Is the waterspout an animal, a place, a person, or an object?"],
  ["Hey Diddle Diddle", "Where is the dog in the rhyme picture?"],
  ["Five Little Monkeys", "How is the bed related in the picture?"],
  ["Twinkle Twinkle Little Star", "How is the star related in the picture?"],
]
  .map(([r, q]) => pick(r, q))
  .filter(Boolean)
  .map((s) => [s.rhyme, s.question, s.answer, `${s.none}${s.none_ok ? " ✓" : ""}`, `${s.full}${s.full_ok ? " ✓" : ""}`]);
const tmplRows = EXTRA.templates.map((t) => [t.type, t.template, String(t.n), fmt1(t.none), fmt1(t.full), fmt1(t.lookup)]);
const sgn = (x, f = d1) => `${x >= 0 ? "+" : "−"}${f(Math.abs(x))}`;
const statRows = ORDER.map((k) => {
  const s = SST[k];
  const base = k === "none";
  return [
    LABEL[k],
    d1(s.test_mean),
    d2(s.test_sd),
    `${d1(s.ci95[0])}–${d1(s.ci95[1])}`,
    d1(s.cv),
    base ? "–" : sgn(s.delta_vs_none),
    base ? "–" : sgn(s.rel_error_reduction),
    base ? "–" : d2(s.welch_p),
    base ? "–" : sgn(s.cohen_d, d2),
  ];
});
const beyondRows = ORDER.map((k) => {
  const s = SST[k];
  return [LABEL[k], s.correct_per_seed.join(" / "), d1(s.anls_mean), sgn(s.anls_minus_acc), d1(s.macro_type_mean), d1(s.worst_type_mean), sgn(s.val_minus_test)];
});
const effectWord = (d) => (Math.abs(d) >= 0.8 ? "large" : Math.abs(d) >= 0.5 ? "medium" : Math.abs(d) >= 0.2 ? "small" : "negligible");
const minP = Math.min(...ORDER.filter((k) => k !== "none").map((k) => SST[k].welch_p));
const TY = RK.type;
const RL = RK.relatedness;
const RG = RK.ranking;
const typeRow = (name, m) => [name, p1(m.accuracy), p1(m.macro_precision), p1(m.macro_recall), p1(m.macro_f1), d2(m.kappa)];
const relRow = (name, m) => [name, p1(m.precision), p1(m.recall), p1(m.f1), p1(m.accuracy)];
const rankRow = (name, m) => [name, d2(m.p_at_1), d2(m.mrr), d2(m.ndcg_at_3), d2(m.hit_at_3)];
const PRETTY = {
  object_attribute: "object–attribute", object_colour: "object–colour", character_action: "character–action",
  object_action: "object–action", character_place: "character–place", sound_of: "sound of",
  objects_together: "objects together", characters_together: "characters together", couplet_rhyme: "couplet rhyme",
  rhyme_repetition: "rhyme repetition", quantity: "quantity", unrelated: "unrelated",
};
const perClass = Object.entries(TY.learned_loro.per_class).filter(([c]) => c !== "unrelated");
const perfect = perClass.filter(([, m]) => m.f1 === 1).map(([c, m]) => `${PRETTY[c]} (${m.tp})`);
const missed = perClass.filter(([, m]) => m.f1 === 0).map(([c]) => PRETTY[c]);
const readRow = (name, m) => [name, String(m.texts), d1(m.words_per_sentence), d2(m.syllables_per_word), d1(m.flesch_reading_ease), d1(m.fk_grade), d1(m.polysyllable_rate), d1(m.jargon_rate)];
const TGC = TG.conditions;
const tapRow = (name, k) => [name, TGC[k].taps.toLocaleString("en-US"), d1(TGC[k].word), d1(TGC[k].object), d1(TGC[k].all)];
const RDO = RD.relation_label_wording;
const RDN = RD.kid_sentence;

const ch6 = [
  ...chapter(6, "Results and Discussion"),
  h2("6.1 Experimental Setup"),
  para(
    `Every model experiment draws on the RhymeTextVQA export of Table 6.1 and uses the settings of Table 5.2. We trained each of the six ablations under ${NSEED} seeds (${SEEDS}) and scored the best-on-validation checkpoint against the 141 test questions. Since training halts the moment validation accuracy (computed in batches of 32) hits 0.70, validation accuracy is close to constant by construction, and comparisons are made on the test split instead. Table 6.2 shows validation values recomputed by the evaluation script in batches of 4, which is why they are not exactly 0.70: padding is unmasked in the fusion encoder, so what else is in a batch nudges the predictions (Section 7.3). Each test question carries 0.71 percentage points.`
  ),
  para(
    "The chapter reports four groups of measures, defined in Section 3.10: answer quality and its variation across seeds (Sections 6.2 to 6.4), relation typing and ranking (Section 6.5), readability of the explanations (Section 6.6), and tap grounding and response time (Sections 6.7 and 6.8)."
  ),
  ...table(
    "Table 6.1",
    "Size of RhymeTextVQA, counted from data/rhyme_textvqa.db and data/exports.",
    ["Item", "Value"],
    [
      ["Rhymes / page variants / pages", "12 / 5 per rhyme / 60"],
      ["OCR tokens", "1,325 (15–30 per page; 4.25 verse lines per page)"],
      ["Illustration objects", "165 (29 distinct labels)"],
      ["Question–answer pairs", "1,405: text 540, object 555, relation 310"],
      ["Split (question level)", "train 1,124 / val 140 / test 141"],
      ["Answer vocabulary", "96 classes"],
      ["Human-reviewed pairs", "0 (all template-generated)"],
    ],
    { widths: [0.4, 0.6], leftAll: true }
  ),
  h2("6.2 Ablation Results"),
  para(
    `Table 6.2 and Figure 6.1 give the six configurations. The ${SHORT[BEST]} configuration had the highest mean test accuracy, ${ms(S[BEST].test)}%, and the ${SHORT[WORST]} configuration the lowest, ${ms(S[WORST].test)}%, a spread of ${GAP_MEANS.toFixed(1)} points between configuration means. Each single-cue model (TSS, SCP and VA alone) scored above the baseline on average, while combining all three did not. The seeds of one configuration differed by as much as ${MAX_RANGE.toFixed(1)} points (${SHORT[MAX_RANGE_KEY]}), so Section 6.4 tests which of these differences are larger than seed noise.`
  ),
  ...table(
    "Table 6.2",
    `RhymeTextVQA ablations: average ± population standard deviation across ${NSEED} seeds, with VQA accuracy and ANLS in %.`,
    ["Configuration", "Val acc.", "Test acc.", "Test ANLS", "Test acc. per seed", "Epochs"],
    ORDER.map((k) => [LABEL[k], ms(S[k].val), ms(S[k].test), ms(S[k].anls), S[k].test.map(pct).join(" / "), fmt1(mean(S[k].epochs))]),
    { widths: [0.26, 0.14, 0.14, 0.14, 0.21, 0.11], highlight: [1] }
  ),
  ...figure("fig6_2_ablation.png", "Figure 6.1", `Test VQA accuracy for every configuration under each of the ${NSEED} seeds. Because the ranges overlap, most gaps between configurations are no bigger than the change caused by the seed.`, 5.6),
  para(
    `An earlier single-seed run had placed the full model at ${pct(ORIG.full.test)}% against ${pct(ORIG.none.test)}% for the baseline. Re-training the same configurations with the same seed produced different training histories (Table 5.3), and with three seeds the full model falls to the bottom of the table. A single run on 141 questions is therefore not enough to rank configurations, which is why every claim below rests on three seeds and an explicit test.`
  ),
  para(
    "The validation curves behind these figures are plotted in Figure 6.2. After the first epoch every run sits between 45% and 61%, and all of them pass 70% somewhere between the third and seventh epoch. The curves do not rise steadily: VA-only with seed 42 falls from 68% to 56% at epoch 5 and then climbs back, a reminder that a rule which stops at a threshold can hinge on one unlucky epoch. Each individual run is listed in Table G.1 (Appendix G)."
  ),
  ...figure("fig6_2_training_curves.png", "Figure 6.2", "VQA accuracy on validation after each epoch, one curve per configuration and seed; the dashed line marks the 70% stopping point.", 5.6),
  h2("6.3 What the Test Split Measures"),
  para(
    `Table 6.3 adds two baselines that learn nothing, to reveal what the test really asks. One answers with whatever training answer was most common for the identical question wording; the other does the same but also requires the same rhyme. The second gets ${LOOK.question_rhyme.all.toFixed(1)}%, since each test question was already seen in training, with the same rhyme and the same answer: all five page variants of a rhyme carry one verse and hence one set of questions. Wording alone is enough for ${LOOK.question.all.toFixed(1)}% (${LOOK.question.relation.toFixed(1)}% on relation questions), because a template like “Is the sheep an animal, a place, a person, or an object?” practically gives the answer away.`
  ),
  ...table(
    "Table 6.3",
    `Test VQA accuracy (%) split by question type, averaged across ${NSEED} seeds, beside two lookup baselines used as diagnostics.`,
    ["Configuration", "Text (54)", "Object (56)", "Relation (31)", "All (141)"],
    [
      ...ORDER.map((k) => [LABEL[k], pct(S[k].type.text), pct(S[k].type.object), pct(S[k].type.relation), pct(mean(S[k].test))]),
      ["Lookup: question text only", fmt1(LOOK.question.text), fmt1(LOOK.question.object), fmt1(LOOK.question.relation), fmt1(LOOK.question.all)],
      ["Lookup: question text + rhyme", fmt1(LOOK.question_rhyme.text), fmt1(LOOK.question_rhyme.object), fmt1(LOOK.question_rhyme.relation), fmt1(LOOK.question_rhyme.all)],
    ],
    { widths: [0.36, 0.16, 0.16, 0.16, 0.16], separators: [6] }
  ),
  para(
    `Every configuration gets text questions, whose answers are titles or words of the verse, very nearly all right (${pct(Math.min(...ORDER.map((k) => S[k].type.text)))}–${pct(Math.max(...ORDER.map((k) => S[k].type.text)))}% on average); knowing which rhyme is on the page is all it takes. The differences between models come almost entirely from object and relation questions, and for relation questions the networks (${pct(Math.min(...ORDER.map((k) => S[k].type.relation)))}–${pct(Math.max(...ORDER.map((k) => S[k].type.relation)))}%) do worse than the wording-only lookup (${LOOK.question.relation.toFixed(1)}%). Stopping at 0.70 on validation ends training before every template has been picked up, so the final number is mostly a matter of which templates had been learnt at that moment.`
  ),
  para(
    "Table 6.4 breaks the scores down by template. Both models are at or close to 100% on all nine text templates. Two object templates are worth a closer look. “Which picture label is '<label>'?” already contains its answer, and the wording-only lookup never misses it, yet the networks manage only about half: the question has been squeezed into an average of word vectors (Equation 3.4), and a classifier has no way to copy a word out of it. The category template (“Is the <label> an animal, …?”) is just as fully fixed by the label, and still the networks score only 38–47%."
  ),
  ...table(
    "Table 6.4",
    `Test VQA accuracy (%) for each template, for none and full averaged across ${NSEED} seeds, and for the wording-only lookup.`,
    ["Type", "Template", "n", "none", "full", "Lookup"],
    tmplRows,
    { widths: [0.1, 0.5, 0.07, 0.11, 0.11, 0.11], size: 18, leftAll: true }
  ),
  para(
    "To score well on this split a model only has to recognise the rhyme on the page and recall the answer the template produced for it. The page words identify the rhyme almost at once, which leaves the relation cues little to add. Section 6.2 should therefore be read as a measure of how far each network had memorised the training templates when early stopping fired, not as a direct measure of relational reasoning."
  ),
  h2("6.4 Statistical Analysis and Metrics Beyond Accuracy"),
  para(
    `Table 6.5 applies the measures of Section 3.10.2 to the seed results. The TSS-only model is ${d1(SST.tss.delta_vs_none)} points above the baseline, which removes ${d1(SST.tss.rel_error_reduction)}% of the baseline’s errors, with a ${effectWord(SST.tss.cohen_d)} effect size (*d* = ${d2(SST.tss.cohen_d)}). SCP-only follows with +${d1(SST.scp.delta_vs_none)} points (*d* = ${d2(SST.scp.cohen_d)}, ${effectWord(SST.scp.cohen_d)}). Both single cues are also by far the most stable configurations: their coefficients of variation are ${d1(SST.tss.cv)}% and ${d1(SST.scp.cv)}%, against ${d1(SST.none.cv)}% for the baseline, and their 95% confidence intervals (${d1(SST.tss.ci95[0])}–${d1(SST.tss.ci95[1])}% and ${d1(SST.scp.ci95[0])}–${d1(SST.scp.ci95[1])}%) lie wholly above the baseline mean of ${d1(SST.none.test_mean)}%.`
  ),
  para(
    `None of the differences is statistically significant: the smallest Welch *p*-value is ${d2(minP)}. The reason is the baseline itself. Its three seeds answered ${SST.none.correct_per_seed.join(", ")} of 141 questions, so its own interval spans ${d1(SST.none.ci95[0])}–${d1(SST.none.ci95[1])}%, and with *n* = 3 the *t*-distribution has only two degrees of freedom. The fair reading is that the verse-line TSS module gives a consistent, large-effect improvement in mean accuracy and a sharp reduction in run-to-run variance, which more seeds and a held-out-rhyme split must confirm. Adding all three cues together (*d* = ${d2(SST.full.cohen_d)}) brings no benefit on this data.`
  ),
  ...table(
    "Table 6.5",
    `Each configuration’s test accuracy tested against the baseline without modules (${NSEED} seeds; s denotes the sample standard deviation; Equations 3.29–3.31).`,
    ["Configuration", "Mean (%)", "s", "95% CI (%)", "CV (%)", "Δ vs none", "Error reduction (%)", "Welch p", "Cohen’s d"],
    statRows,
    { widths: [0.2, 0.08, 0.07, 0.13, 0.07, 0.1, 0.12, 0.1, 0.13], size: 17, highlight: [1] }
  ),
  para(
    `Table 6.6 looks past overall accuracy. Counting correct answers per seed makes the stability visible: TSS-only answered ${SST.tss.correct_per_seed.join(", ")} questions, the baseline anywhere from ${Math.min(...SST.none.correct_per_seed)} to ${Math.max(...SST.none.correct_per_seed)}. The macro accuracy over the three question types and the worst-type accuracy (Equation 3.28) penalise a model that is good only at the easy text questions; TSS-only leads on both (${d1(SST.tss.macro_type_mean)}% and ${d1(SST.tss.worst_type_mean)}%, against ${d1(SST.none.macro_type_mean)}% and ${d1(SST.none.worst_type_mean)}%), so its gain is not confined to one question type. ANLS is between ${d1(Math.min(...ORDER.map((k) => SST[k].anls_minus_acc)))} and ${d1(Math.max(...ORDER.map((k) => SST[k].anls_minus_acc)))} points above accuracy for every configuration: wrong answers are almost never near-misses of the right string but different answers from the vocabulary, which is expected from a closed-vocabulary classifier. The validation–test gap stays within about two points, so no configuration was selected by luck on the validation set.`
  ),
  ...table(
    "Table 6.6",
    "Further measures on the test split, averaged across seeds, with accuracies in %.",
    ["Configuration", "Correct / 141 per seed", "ANLS", "ANLS − acc.", "Macro type acc.", "Worst type acc.", "Val − test"],
    beyondRows,
    { widths: [0.24, 0.17, 0.1, 0.12, 0.13, 0.12, 0.12], size: 18, highlight: [1] }
  ),
  h2("6.5 Relation Ranker Evaluation"),
  para(
    `The ranker of Section 3.8 was evaluated on its ${RK.pairs} labelled pairs (${RK.related_pairs} related, ${RK.pairs - RK.related_pairs} unrelated, ${RK.types_used} outcome types, ${RK.rhymes} rhymes) by leave-one-rhyme-out cross-validation. Three baselines use the same inputs: the majority type; hand-written *pattern rules* that return the first relation whose pattern flag fires; and the fixed blend of Equation 3.18, whose relatedness threshold was tuned on the training folds only. Table 6.7 reports relation typing, Table 6.8 the related/unrelated decision and Table 6.9 ranking.`
  ),
  ...table(
    "Table 6.7",
    "Predicting the relation type across all outcomes: accuracy and macro-averaged precision, recall and F1 in %, Equations 3.32–3.33.",
    ["Method", "Accuracy", "Macro-P", "Macro-R", "Macro-F1", "Cohen’s κ"],
    [
      typeRow(`Majority type (${PRETTY[TY.majority.label]})`, TY.majority),
      typeRow("Pattern rules", TY.rule_flags),
      typeRow("Learned ranker, fit and test on all pairs", TY.learned_resubstitution),
      typeRow("Learned ranker, leave-one-rhyme-out", TY.learned_loro),
    ],
    { widths: [0.4, 0.12, 0.12, 0.12, 0.12, 0.12], highlight: [3] }
  ),
  para(
    `Fitted on all pairs, the ranker reproduces every label, which only shows that the features separate the classes. The honest figure is the held-out one: ${p1(TY.learned_loro.accuracy)}% accuracy and κ = ${d2(TY.learned_loro.kappa)}, substantial agreement on twelve outcomes where the majority type reaches ${p1(TY.majority.accuracy)}%. Per class, the held-out ranker is perfect on ${perfect.join(", ")}, the types that occur in several rhymes. It fails on ${missed.join(", ")}: each of these occurs in a single rhyme, so when that rhyme is held out the model has never seen an example. The pattern rules score higher (${p1(TY.rule_flags.accuracy)}%), but they were written alongside the same lexicons and labels and are an optimistic reference rather than a fair competitor.`
  ),
  ...table(
    "Table 6.8",
    "Deciding whether a pair is related, with each rhyme held out in turn; precision, recall and F1 of the “related” class in %.",
    ["Method", "Precision", "Recall", "F1", "Accuracy"],
    [
      relRow("Same verse line", RL.same_line),
      relRow("Fixed blend (Eq. 3.18), tuned threshold", RL.fixed_blend),
      relRow("Pattern rules", RL.rule_flags),
      relRow("Learned ranker (Eq. 3.24)", RL.learned_loro),
    ],
    { widths: [0.44, 0.14, 0.14, 0.14, 0.14], highlight: [3] }
  ),
  para(
    `In Table 6.8, the fixed blend’s best threshold on the training folds simply marks every pair as related: recall is ${p1(RL.fixed_blend.recall)}% but precision equals the share of related pairs (${p1(RL.fixed_blend.precision)}%), so it cannot reject “sheep–sir” or “wool–yes”. The same-line rule never makes a false link but misses ${RL.same_line.fn} of ${RK.related_pairs} real ones, such as “sheep–wool” across a line break. The learned ranker keeps the perfect precision (no unrelated pair is ever presented to the child) while recovering ${p1(RL.learned_loro.recall)}% of the real links.`
  ),
  ...table(
    "Table 6.9",
    `Ordering partner words for ${RG.learned_loro.queries} focus words from held-out rhymes, roughly ${d1(RG.learned_loro.mean_candidates)} candidates per word (Equations 3.34–3.35).`,
    ["Method", "P@1", "MRR", "nDCG@3", "Hit@3"],
    [
      rankRow("Nearest word in reading order", RG.nearest_word),
      rankRow("Fixed blend (Eq. 3.18)", RG.fixed_blend),
      rankRow("Pattern rules", RG.rule_flags),
      rankRow("Learned ranker, leave-one-rhyme-out", RG.learned_loro),
    ],
    { widths: [0.44, 0.14, 0.14, 0.14, 0.14], highlight: [3] }
  ),
  para(
    `Ranking is where the learned model matters most (Table 6.9 and Figure 6.3a). It places a correct partner first for ${p0(RG.learned_loro.p_at_1)}% of focus words and within the top three for ${p0(RG.learned_loro.hit_at_3)}%, with MRR ${d2(RG.learned_loro.mrr)}. The fixed blend reaches only ${p0(RG.fixed_blend.p_at_1)}% at rank 1 (MRR ${d2(RG.fixed_blend.mrr)}), barely above taking the nearest word (${p0(RG.nearest_word.p_at_1)}%, MRR ${d2(RG.nearest_word.mrr)}), because both reward closeness rather than meaning. The ranker also beats the pattern rules (MRR ${d2(RG.rule_flags.mrr)}), even though the rules type relations more accurately: a rule either fires or not, whereas Equation 3.25 grades every candidate and so orders several plausible partners sensibly. Since the children’s interface shows only the first few links, P@1 and Hit@3 are the measures that matter in practice.`
  ),
  ...figure("fig6_5_metrics.png", "Figure 6.3", "Ranking and tap results. (a) How well four methods order partner words on rhymes kept out of training. (b) Fraction of simulated taps landing on the intended word or picture as the Gaussian finger error increases (Equation 3.37).", 5.8),
  h2("6.6 Explanation Readability"),
  para(
    `Table 6.10 applies Equation 3.36 to the ${RDN.texts} related labelled pairs, phrased in the earlier relation-label style and with the current kid sentences, and to the ${RD.offline_object_template.texts} offline object templates of Table F.1. The earlier wording, for example “${RD.examples[1].old}”, scores at grade ${d1(RDO.fk_grade)} with technical terms in ${d1(RDO.jargon_rate)}% of sentences, out of reach of most five-year-olds. The kid sentence for the same pair, “${RD.examples[1].new}”, cuts sentence length from ${d1(RDO.words_per_sentence)} to ${d1(RDN.words_per_sentence)} words, raises Reading Ease from ${d1(RDO.flesch_reading_ease)} to ${d1(RDN.flesch_reading_ease)} and removes jargon entirely. Its grade of ${d1(RDN.fk_grade)} lies below the range the formula was calibrated for and should be read simply as “easier than first-grade text”. The offline templates are similarly easy but still use a technical word in ${d1(RD.offline_object_template.jargon_rate)}% of cases (typically “object”).`
  ),
  ...table(
    "Table 6.10",
    "How easy each style of explanation is to read (Equation 3.36); easier text has a larger Reading Ease and a smaller grade.",
    ["Wording", "Texts", "Words / sentence", "Syllables / word", "Reading Ease", "FK grade", "Words ≥ 3 syllables (%)", "Jargon (%)"],
    [
      readRow("Earlier relation labels", RDO),
      readRow("Kid sentences (Table 3.5)", RDN),
      readRow("Offline object templates (Table F.1)", RD.offline_object_template),
    ],
    { widths: [0.25, 0.08, 0.11, 0.11, 0.11, 0.1, 0.13, 0.11], size: 18, highlight: [1] }
  ),
  h2("6.7 Tap Grounding"),
  para(
    `Equation 3.14 was tested on the ${TG.pages} illustrated pages of the application’s current library (${TG.words} word boxes and ${TG.objects} picture regions). A tap at the centre of each target, and ten taps at random points inside each box, reached the intended element every time (Table 6.11). Gaussian finger noise was then added around the centre. Picture regions are large and stay at 100% throughout. Words, whose median box is ${TG.median_word_box[0]} × ${TG.median_word_box[1]} pixels, stay above 99% up to σ = 8 pixels and fall to ${d1(TGC.noise_12px.word)}% at 12 pixels and ${d1(TGC.noise_16px.word)}% at 16 pixels, when the finger regularly lands on the line above or below. Because the nearest-centre fallback always returns something, a miss gives a neighbouring word rather than an error; larger line spacing in kids mode would push the curve in Figure 6.3b further right.`
  ),
  ...table(
    "Table 6.11",
    "Share of taps (%) reaching the intended element on the application’s rhyme pages, Equation 3.37.",
    ["Tap position", "Taps", "Words", "Pictures", "All"],
    [
      tapRow("Centre of the box", "centre"),
      tapRow("Uniform inside the box", "uniform_inside"),
      tapRow("Centre + noise, σ = 4 px", "noise_4px"),
      tapRow("Centre + noise, σ = 8 px", "noise_8px"),
      tapRow("Centre + noise, σ = 12 px", "noise_12px"),
      tapRow("Centre + noise, σ = 16 px", "noise_16px"),
    ],
    { widths: [0.36, 0.16, 0.16, 0.16, 0.16] }
  ),
  h2("6.8 Response Time"),
  para(
    `Table 5.4 lists the measured cost of each request. The interactive kids-mode path, from tap to ranked context, has a median of ${msf(LAT.context_kids_word.median_ms)} ms for a word and ${msf(LAT.context_kids_picture.median_ms)} ms for a picture, and the offline explanation ${msf(LAT.explain_kids_offline.median_ms)} ms. With the hosted language model enabled, a complete explanation for a word took a median of ${(LIVE.median_ms / 1000).toFixed(2)} s over ${LIVE.n} taps (95th percentile ${(LIVE.p95_ms / 1000).toFixed(2)} s), well inside the 25-second deadline and short enough that the spoken answer follows the tap without a noticeable pause. RhymeSLA itself needs ${T.full.per_question_ms.toFixed(1)} ms per question on the CPU with all modules switched on, against ${T.none.per_question_ms.toFixed(1)} ms without them, so the relation modules add about ${(100 * (T.full.per_question_ms / T.none.per_question_ms - 1)).toFixed(0)}% to inference time and only ${(T.full.params - T.none.params).toLocaleString("en-US")} parameters.`
  ),
  h2("6.9 Error Analysis"),
  para(
    `For seed 42 we lined up the none and full models one question at a time. Out of 141 test questions, none earned full credit on ${nOk("none")} and full on ${nOk("full")}; ${onlyFull} were solved by full alone, ${onlyNone} by none alone, and ${bothWrong} by neither. Representative mistakes appear in Table 6.12, and they sort into three kinds.`
  ),
  ...table(
    "Table 6.12",
    "Representative mistakes made on the test split by none and full with seed 42; ✓ means the answer was right.",
    ["Rhyme", "Question", "Gold", "none", "full"],
    errorRows,
    { widths: [0.2, 0.38, 0.14, 0.14, 0.14], size: 18, leftAll: true }
  ),
  ...bullets([
    "**Right page, wrong object.** Mostly the models know the rhyme yet name another object from the same page. Asked about the spider on Little Miss Muffet, they answer “girl” or “bowl”; asked for object 2 on Humpty Dumpty, none answers “egg”. The guess is drawn from the correct handful of answers, but the question's pointer to one object is not followed.",
    "**Category confusion.** Faced with the category template, the none model often falls back on “animal”, the answer it saw most in training, even for a person or a place (girl → animal, waterspout → animal). The full model slips this way less often.",
    "**Crowded pages.** On Hey Diddle Diddle there are five objects, each with its own hint, and both models frequently answer with the hint of a different object (dog → “with spoon” or “over moon”).",
  ]),
  para(
    "Not one of these mistakes is about word positions or line grouping, the very things TSS, SCP and VA capture. Each is about tying a word in the question to the correct object, which is why the relation modules move test accuracy so little here."
  ),
  para(
    `Table 6.13 splits test accuracy by rhyme. The more objects a rhyme has, the worse the models do: Hey Diddle Diddle, with five overlapping objects and five hints, gets ${EXTRA.per_rhyme.find((r) => r.title === "Hey Diddle Diddle").none.toFixed(1)}% (none) and ${EXTRA.per_rhyme.find((r) => r.title === "Hey Diddle Diddle").full.toFixed(1)}% (full), while Hickory Dickory Dock, with two objects, reaches ${EXTRA.per_rhyme.find((r) => r.title === "Hickory Dickory Dock").none.toFixed(1)}% for both. Each rhyme has only 7 to 17 test questions, so a gap of a few points can be one question.`
  ),
  ...table(
    "Table 6.13",
    `Test VQA accuracy (%) for each rhyme, averaged across ${NSEED} seeds, next to how many objects its pages contain.`,
    ["Rhyme", "Objects", "Test questions", "none", "full"],
    EXTRA.per_rhyme.map((r) => [
      r.title,
      String(EXTRA.rhymes.find((x) => x.title === r.title).objects.length),
      String(r.n),
      r.none.toFixed(1),
      r.full.toFixed(1),
    ]),
    { widths: [0.4, 0.14, 0.18, 0.14, 0.14] }
  ),
  h2("6.10 Qualitative Analysis"),
  h3("6.10.1 Tapping a Word"),
  para(
    "Figure 5.1 shows a tap on “sheep” in the first line of *Baa, Baa, Black Sheep*, captured with the first version of the interface, which ranked by the fixed blend. Its top neighbours are black, baa and Baa, all on the same line with TSS 0.90, and “wool” on the next line comes fourth although it is the nearest word (SCP 0.95). With the learned ranker the same tap returns wool (object–attribute), black (object–colour) and baa (sound of), and because a colour link exists the first move is a visual hint: “Look at the picture. The sheep has wool. The sheep is black.” The duplicated “baa, Baa” entries no longer push “wool” down the list."
  ),
  h3("6.10.2 Tapping a Picture"),
  para(
    "In Figure 6.4 the sheep drawing has been tapped. The picture wins over any word, the hint “has wool” appears, and the explanation is built from the category and that hint. The word “sheep” comes top because it matches the object's label, and the bag drawing is next. Pictures have no verse line, so after that the order mostly follows distance, which a teacher can see from the lines drawn across the page."
  ),
  ...figure("fig6_1_ui_picture_tap.png", "Figure 6.4", "Screenshot of kids mode once the sheep drawing has been tapped. The picture is chosen ahead of any word, its hint is displayed, and dashed lines lead to the six neighbours with the best scores."),
  h3("6.10.3 A Crowded Page"),
  para(
    "Figure 6.5 shows a tap on the cow of a Hey Diddle Diddle page with five overlapping shapes. Object-first hit testing still selects the cow, and the explanation uses its hint (“over moon”). In this screenshot, taken with the fixed blend, the neighbours are dominated by the adjacent pictures cat and moon (SCP 0.90, VA 1.00, because the shapes share one colour), and the rest of the line “The cow jumped over the moon” is missing. The learned ranker instead links the cow to the moon (character–place) and to “jumped” (character–action), the reading a teacher would give. It also wrongly links the cow to “laughed” from the next line, because the verb lexicon does not record who performs each action; tracking the subject of each verse line would remove this error."
  ),
  ...figure("fig_ui_kids_cow.png", "Figure 6.5", "Screenshot of kids mode with the cow tapped on Hey Diddle Diddle, ranked by the fixed blend. Neighbouring shapes that overlap and share a colour end up above the line of verse that is actually about the cow."),
  h3("6.10.4 An Uploaded Page"),
  para(
    "Loaded through the general document mode (Figure 5.2), the same page acts differently. EasyOCR hands back boxes that hold whole phrases and no verse line, so one tap picks up a phrase and its neighbours are chosen by distance alone; a tap away from the text counts as a picture tap, and the vision-capable model describes the cropped area. This messier situation, with no tidy word boundaries, is exactly what SLA was built for, and it previews what the rhyme pipeline will meet on real scanned books."
  ),
  h2("6.11 Discussion"),
  ...paras([
    `The results are mixed in an informative way. On the question-answering benchmark, the verse-line TSS module gives the best and most stable model (+${d1(SST.tss.delta_vs_none)} points, ${d1(SST.tss.rel_error_reduction)}% fewer errors, *d* = ${d2(SST.tss.cohen_d)}, CV ${d1(SST.tss.cv)}%), but the split allows memorisation and three seeds are too few for significance, so the gain is promising rather than proven. In the application, where the question is which words a child should be shown, the evidence is clearer: typed, learned relations beat distance-based ranking by a wide margin on held-out rhymes (P@1 ${d2(RG.learned_loro.p_at_1)} against ${d2(RG.fixed_blend.p_at_1)}), never show an unrelated pair, and produce sentences at below first-grade difficulty.`,
    "The training pages themselves hold the cues back in two ways. Every verse word is printed in the same colour, so VA finds almost every pair alike (Figure 3.4(b)) and learns little, which is a plausible reason why VA adds nothing on top of TSS and SCP. The word boxes are also perfect, while SLA was designed for the opposite situation, pulling apart unrelated words in messy OCR output. A real picture book, with fancy title lettering, coloured captions and recognition mistakes, would give all three cues something to work on.",
    "What should be done next follows directly. Keeping entire rhymes out of training would end memorisation, yet a classifier with a fixed answer list has no way to output the title of a rhyme it has never met. A fair trial of the relation modules thus needs three things together: a split by rhyme, a decoder able to copy OCR words (as M4C [5] and SLA’s T5 decoder [1] do), and five or more seeds for each configuration.",
  ]),
  h2("6.12 Threats to Validity"),
  para("Table 6.14 lists the main threats and how each is handled."),
  ...table(
    "Table 6.14",
    "Possible threats to the conclusions and what was done about each.",
    ["Threat", "Effect", "Handling in this report"],
    [
      ["Shared templates across splits", "Test accuracy partly measures memorisation", "Lookup baselines (Table 6.3); module gains reported as indicative"],
      ["Seed variance, n = 3", "Wide intervals, low test power", "Means, sample s, 95% CIs, Welch tests and effect sizes (Table 6.5)"],
      ["Early stopping at 0.70", "Validation accuracy fixed by design", "Test accuracy used for comparison"],
      ["Small test set (141)", "One question = 0.71 points", "Correct counts per seed listed (Table 6.6)"],
      ["Unmasked padding in fusion", "Predictions depend on batching", "All reported metrics use evaluation batch size 4"],
      ["Synthetic pages, perfect OCR", "VA and TSS under-exercised", "Stated as a limitation; EasyOCR path shown in Figure 5.2"],
      ["Small labelled relation set (37 pairs)", "Ranker estimates are noisy", "Leave-one-rhyme-out evaluation; rule and blend baselines on the same data"],
      ["Readability formulas", "Not calibrated below grade 1", "Words per sentence and jargon rate reported alongside"],
      ["Simulated taps", "Real finger error may differ", "Several noise levels; user study listed as future work"],
      ["Unreviewed QA pairs, no user study", "Template errors; pedagogical value not measured", "Reviewed flag reported; classroom study in future work"],
    ],
    { widths: [0.28, 0.3, 0.42], leftAll: true }
  ),
  h2("6.13 Relation to Published SLA Results"),
  para(
    "Nothing in this chapter should be set against the numbers in Table 2.2. SLA learns from TextVQA and ST-VQA using detector features, a full-scale OCR engine and a T5 decoder; RhymeSLA is a classifier of about 2.3 million weights that has seen 1,124 template questions. We therefore say nothing about how well SLA performs, and we do not claim to equal it."
  ),
];

// ================================================================== CHAPTER 7
const ch7 = [
  ...chapter(7, "Conclusion and Future Work"),
  h2("7.1 Conclusion"),
  ...paras([
    "With Tap2Explain, the context-relation ideas behind SLA become something a young child can actually use while reading. On the modelling side we built a trainable network with a TSS module that knows about verse lines, SCP and VA attention biases, and a stream for picture objects. On the application side, a rhyme hierarchy and a learned ranker work out which words and pictures go together and how; an adaptive policy picks the kind of reply; and the reply is spoken. Everything runs on one laptop, a tap is answered within milliseconds from the templates or in under a second through the hosted language model, and the dataset, model and application all read the same database.",
    `The evaluation went beyond a single accuracy figure. Across three seeds the TSS-only model had the highest and most stable test accuracy (${d1(SST.tss.test_mean)}% against ${d1(SST.none.test_mean)}%, Cohen’s *d* = ${d2(SST.tss.cohen_d)}), though the difference is not yet significant and the split permits memorisation. On held-out rhymes the learned ranker ranked a correct partner first ${p0(RG.learned_loro.p_at_1)}% of the time against ${p0(RG.fixed_blend.p_at_1)}% for the fixed blend, its explanations dropped from grade ${d1(RDO.fk_grade)} to below grade 1 with no jargon, and word taps stayed ${d1(TGC.noise_12px.word)}% accurate under 12-pixel finger noise. Setting out the gains next to their limits shows precisely what must change before anyone can give a firm verdict on the relation modules.`,
  ]),
  h2("7.2 Contributions"),
  ...bullets([
    "RhymeTextVQA, whose pipeline records licences and outputs 60 pages, 1,325 word boxes tagged with verse lines, 165 picture objects and 1,405 question–answer pairs, stored in SQLite and as JSONL.",
    "RhymeSLA: switchable TSS (with a verse-line prior), SCP and VA modules, six reproducible ablations over three seeds, and a statistical comparison with confidence intervals, significance tests and effect sizes.",
    "A rhyme hierarchy with a spelling-based rhyme key, and a learned softmax relation ranker that names eleven relation types and outperforms distance-based ranking on held-out rhymes.",
    "Child-level sentence patterns and an adaptive teaching policy grounded in dialogic-reading research, evaluated with readability formulas.",
    "Tap2Explain: a React and FastAPI web application with object-first tap resolution, picture taps on uploaded pages, spoken output and an offline fallback.",
  ]),
  h2("7.3 Limitations"),
  ...bullets([
    "Training and test questions come from the same pages and templates, so part of any module gain may be memory rather than understanding (Section 6.3).",
    "With only three seeds behind each configuration, none of the differences we saw is statistically significant (Section 6.4).",
    "Only 37 labelled pairs teach the ranker, and a relation type that appears in just one rhyme is missed whenever that rhyme is the held-out one (Section 6.5).",
    "The training pages are generated: pictures are tagged shapes, all verse text shares one colour, long lines run on without wrapping, and busy pages have overlapping objects.",
    "Padding is not masked in the fusion encoder, so a prediction can change with what else is in the batch.",
    "Offline picture templates paste the relation hint in unchanged, and the sentence that results is sometimes ungrammatical (Table F.1).",
    "No teacher has yet checked the generated questions or explanations, and the system has not been tried with children.",
  ]),
  h2("7.4 Future Work"),
  ...bullets([
    "Split RhymeTextVQA by rhyme, so that test pages, verses and questions are all new to the model; collect more rhymes so each fold is large enough; and use five or more seeds per configuration.",
    "Swap the fixed-vocabulary classifier for a decoder that can copy OCR words, so that held-out rhymes can be answered at all.",
    "Label relation pairs for all twelve rhymes, preferably by two people whose agreement κ is reported, and refit the ranker on the larger set.",
    "Use the illustrated pages and genuine scanned books, read through EasyOCR, for training and testing, so that TSS and VA meet real recognition errors and real colour contrast.",
    "Mask padding in the fusion encoder, and add results for a fixed number of epochs beside the early-stopped ones.",
    "Have teachers vet the question–answer pairs and the explanations, then run a small classroom trial measuring how clear the explanations are, how engaged children stay and how many new words they learn.",
    "Rebuild SLA on TextVQA with the settings given in its paper before comparing against it.",
  ]),
];

// ================================================================== REFERENCES & APPENDICES
const refs = [
  "C. Fang, W. Jiang, Y. Fang, Y. Peng, and Y. Liu, “Separate, locate, and align: Determine context relation of scene text from multiple perspectives in TextVQA,” *IEEE Trans. Circuits Syst. Video Technol.*, vol. 35, no. 11, pp. 11172–11185, Nov. 2025, doi: 10.1109/TCSVT.2025.3577188.",
  "C. Fang, J. Li, L. Li, C. Ma, and D. Hu, “Separate and locate: Rethink the text in text-based visual question answering,” in *Proc. 31st ACM Int. Conf. Multimedia (MM ’23)*, 2023, pp. 4378–4388.",
  "A. Singh, V. Natarajan, M. Shah, Y. Jiang, X. Chen, D. Batra, D. Parikh, and M. Rohrbach, “Towards VQA models that can read,” in *Proc. IEEE/CVF Conf. Computer Vision and Pattern Recognition (CVPR)*, 2019, pp. 8317–8326.",
  "A. F. Biten, R. Tito, A. Mafla, L. Gomez, M. Rusiñol, E. Valveny, C. V. Jawahar, and D. Karatzas, “Scene text visual question answering,” in *Proc. IEEE/CVF Int. Conf. Computer Vision (ICCV)*, 2019, pp. 4290–4300.",
  "R. Hu, A. Singh, T. Darrell, and M. Rohrbach, “Iterative answer prediction with pointer-augmented multimodal transformers for TextVQA,” in *Proc. IEEE/CVF CVPR*, 2020, pp. 9992–10002.",
  "A. F. Biten, R. Litman, Y. Xie, S. Appalaraju, and R. Manmatha, “LaTr: Layout-aware transformer for scene-text VQA,” in *Proc. IEEE/CVF CVPR*, 2022, pp. 16548–16558.",
  "Z. Yang, Y. Lu, J. Wang, X. Yin, D. Florencio, L. Wang, C. Zhang, L. Zhang, and J. Luo, “TAP: Text-aware pre-training for Text-VQA and Text-Caption,” in *Proc. IEEE/CVF CVPR*, 2021, pp. 8751–8761.",
  "J. Kil, S. Changpinyo, X. Chen, H. Hu, S. Goodman, W.-L. Chao, and R. Soricut, “PreSTU: Pre-training for scene-text understanding,” in *Proc. IEEE/CVF ICCV*, 2023, pp. 15224–15234.",
  "S. Antol, A. Agrawal, J. Lu, M. Mitchell, D. Batra, C. L. Zitnick, and D. Parikh, “VQA: Visual question answering,” in *Proc. IEEE ICCV*, 2015, pp. 2425–2433.",
  "A. Vaswani, N. Shazeer, N. Parmar, J. Uszkoreit, L. Jones, A. N. Gomez, Ł. Kaiser, and I. Polosukhin, “Attention is all you need,” in *Advances in Neural Information Processing Systems 30*, 2017, pp. 5998–6008.",
  "C. Raffel, N. Shazeer, A. Roberts, K. Lee, S. Narang, M. Matena, Y. Zhou, W. Li, and P. J. Liu, “Exploring the limits of transfer learning with a unified text-to-text transformer,” *J. Mach. Learn. Res.*, vol. 21, no. 140, pp. 1–67, 2020.",
  "S. Ren, K. He, R. Girshick, and J. Sun, “Faster R-CNN: Towards real-time object detection with region proposal networks,” in *Advances in Neural Information Processing Systems 28*, 2015, pp. 91–99.",
  "F. Borisyuk, A. Gordo, and V. Sivakumar, “Rosetta: Large scale system for text detection and recognition in images,” in *Proc. 24th ACM SIGKDD Int. Conf. Knowledge Discovery & Data Mining*, 2018, pp. 71–79.",
  "I. Loshchilov and F. Hutter, “Decoupled weight decay regularization,” in *Proc. Int. Conf. Learning Representations (ICLR)*, 2019.",
  "I. Loshchilov and F. Hutter, “SGDR: Stochastic gradient descent with warm restarts,” in *Proc. ICLR*, 2017.",
  "C. Szegedy, V. Vanhoucke, S. Ioffe, J. Shlens, and Z. Wojna, “Rethinking the inception architecture for computer vision,” in *Proc. IEEE CVPR*, 2016, pp. 2818–2826.",
  "A. Paszke *et al.*, “PyTorch: An imperative style, high-performance deep learning library,” in *Advances in Neural Information Processing Systems 32*, 2019, pp. 8024–8035.",
  "J. D. Bransford, A. L. Brown, and R. R. Cocking, Eds., *How People Learn: Brain, Mind, Experience, and School*. Washington, DC, USA: National Academy Press, 2000.",
  "Ministry of Education, Government of India, *National Education Policy 2020*, 2020. [Online]. Available: https://www.education.gov.in/",
  "JaidedAI, “EasyOCR,” GitHub repository. [Online]. Available: https://github.com/JaidedAI/EasyOCR",
  "J. P. Kincaid, R. P. Fishburne, R. L. Rogers, and B. S. Chissom, “Derivation of new readability formulas (Automated Readability Index, Fog Count and Flesch Reading Ease formula) for Navy enlisted personnel,” Naval Technical Training Command, Millington, TN, USA, Research Branch Rep. 8-75, 1975.",
  "S. Ramírez, “FastAPI.” [Online]. Available: https://fastapi.tiangolo.com/",
  "Meta Open Source, “React.” [Online]. Available: https://react.dev/",
  "Artifex Software, “PyMuPDF documentation.” [Online]. Available: https://pymupdf.readthedocs.io/",
  "A. Mishra, S. Shekhar, A. K. Singh, and A. Chakraborty, “OCR-VQA: Visual question answering by reading text in images,” in *Proc. Int. Conf. Document Analysis and Recognition (ICDAR)*, 2019, pp. 947–952.",
  "M. Mathew, D. Karatzas, and C. V. Jawahar, “DocVQA: A dataset for VQA on document images,” in *Proc. IEEE/CVF Winter Conf. Applications of Computer Vision (WACV)*, 2021, pp. 2200–2209.",
  "O. Sidorov, R. Hu, M. Rohrbach, and A. Singh, “TextCaps: A dataset for image captioning with reading comprehension,” in *Proc. European Conf. Computer Vision (ECCV)*, 2020, pp. 742–758.",
  "Y. Kant, D. Batra, P. Anderson, A. Schwing, D. Parikh, J. Lu, and H. Agrawal, “Spatially aware multimodal transformers for TextVQA,” in *Proc. ECCV*, 2020, pp. 715–732.",
  "C. Gao, Q. Zhu, P. Wang, H. Li, Y. Liu, A. van den Hengel, and Q. Wu, “Structured multimodal attentions for TextVQA,” *IEEE Trans. Pattern Anal. Mach. Intell.*, vol. 44, no. 12, pp. 9603–9614, 2022.",
  "Y. Xu, M. Li, L. Cui, S. Huang, F. Wei, and M. Zhou, “LayoutLM: Pre-training of text and layout for document image understanding,” in *Proc. 26th ACM SIGKDD Int. Conf. Knowledge Discovery & Data Mining*, 2020, pp. 1192–1200.",
  "Y. Huang, T. Lv, L. Cui, Y. Lu, and F. Wei, “LayoutLMv3: Pre-training for document AI with unified text and image masking,” in *Proc. 30th ACM Int. Conf. Multimedia*, 2022, pp. 4083–4091.",
  "G. Kim, T. Hong, M. Yim, J. Nam, J. Park, J. Yim, W. Hwang, S. Yun, D. Han, and S. Park, “OCR-free document understanding transformer,” in *Proc. ECCV*, 2022, pp. 498–517.",
  "K. Lee, M. Joshi, I. Turc, H. Hu, F. Liu, J. Eisenschlos, U. Khandelwal, P. Shaw, M.-W. Chang, and K. Toutanova, “Pix2Struct: Screenshot parsing as pretraining for visual language understanding,” in *Proc. 40th Int. Conf. Machine Learning (ICML)*, PMLR 202, 2023, pp. 18893–18912.",
  "J. Li, D. Li, S. Savarese, and S. Hoi, “BLIP-2: Bootstrapping language-image pre-training with frozen image encoders and large language models,” in *Proc. 40th ICML*, PMLR 202, 2023, pp. 19730–19742.",
  "G. J. Whitehurst, F. L. Falco, C. J. Lonigan, J. E. Fischel, B. D. DeBaryshe, M. C. Valdez-Menchaca, and M. Caulfield, “Accelerating language development through picture book reading,” *Developmental Psychology*, vol. 24, no. 4, pp. 552–559, 1988.",
  "K. Järvelin and J. Kekäläinen, “Cumulated gain-based evaluation of IR techniques,” *ACM Trans. Inf. Syst.*, vol. 20, no. 4, pp. 422–446, 2002.",
  "B. L. Welch, “The generalization of ‘Student’s’ problem when several different population variances are involved,” *Biometrika*, vol. 34, no. 1–2, pp. 28–35, 1947.",
  "J. Cohen, “A coefficient of agreement for nominal scales,” *Educational and Psychological Measurement*, vol. 20, no. 1, pp. 37–46, 1960.",
  "J. Cohen, *Statistical Power Analysis for the Behavioral Sciences*, 2nd ed. Hillsdale, NJ, USA: Lawrence Erlbaum, 1988.",
];
const backTitle = (text) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    pageBreakBefore: true,
    spacing: { after: 360 },
    children: [new TextRun({ text, font: FONT, size: 32, bold: true })],
  });
const references = [
  backTitle("REFERENCES"),
  ...refs.map(
    (r, i) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { after: 120, line: 300 },
        indent: { left: 600, hanging: 600 },
        tabStops: [{ type: TabStopType.LEFT, position: 600 }],
        children: [new TextRun({ text: `[${i + 1}]\t`, font: FONT, size: 22 }), ...rich(r, { size: 22 })],
      })
  ),
];

const runLog = ORDER.flatMap((k) =>
  RAW.runs[k].map((r) => [LABEL[k], String(r.seed), String(r.epochs_run), pct(r.train_val_vqa_acc), pct(r.val_vqa_acc), pct(r.test_vqa_acc), pct(r.test_anls)])
);
const step = (items) => numbered(items);
const appendix = [
  backTitle("APPENDICES"),
  h2("Appendix A"),
  h3("A.1 Sample JSONL Record"),
  para("A single row of data/exports/train.jsonl, with the answer list and token list cut short:", { after: 100 }),
  ...code([
    "{",
    '  "question_id": "qa_humpty_000",',
    '  "image_path": "pages/humpty_dumpty_0.png",',
    '  "question": "Who sat on a wall?",',
    '  "answers": ["Humpty Dumpty", ... 10 copies],',
    '  "answer_type": "text",',
    '  "ocr_tokens": [{"text": "Humpty", "bbox": [80, 420, 220, 470],',
    '                  "confidence": 1.0, "line_index": 0}, ...],',
    '  "objects": [{"label": "egg", "bbox": [420, 80, 620, 280],',
    '               "attributes": {"category": "character"},',
    '               "relation_hint": "on wall"}],',
    '  "rhyme_id": "humpty_dumpty", "title": "Humpty Dumpty", "split": "train"',
    "}",
  ]),
  h2("Appendix B"),
  h3("B.1 API Example"),
  para("A tap on the first page (page 0) of a rhyme that has already been opened:", { after: 100 }),
  ...code([
    "POST /api/context",
    '{"document_id": "<id>", "page": 0, "x": 399, "y": 452, "mode": "rhyme_kids"}',
    "",
    "200 OK",
    '{"selected_text": "sheep", "selected_type": "text",',
    ' "context": [{"text": "black", "relations": [{"code": "SCP", "score": 0.91},',
    '              {"code": "TSS", "score": 0.9}, {"code": "VA", "score": 0.98}], ...}, ...],',
    ' "object_meta": null}',
  ]),
  para("Sending this body to the explain endpoint gives back the same selection and context plus one extra field, explanation (Table 4.3).", { after: 200 }),
  h2("Appendix C"),
  h3("C.1 Environment"),
  ...bullets([
    "Machine: Apple M3 laptop, eight CPU cores, 16 GB shared memory, macOS 26.5.1; no step uses a GPU.",
    "Python 3.11.13, with the packages pinned in backend/requirements.txt and research/requirements.txt (among them PyTorch 2.14.1 and FastAPI 0.143); the web page is served by Node.js 24.10 with React 18.3 and Vite 5.4.",
    "Once the backend is up, the page is at http://127.0.0.1:5173. The iOS client in mobile/ uses the same API and is not needed to repeat any result.",
    "BUILD_CODE_SECRET in backend/.env is optional; if it is absent, kids mode answers from the offline templates.",
    "The explanation deadlines (25 s unless set) can be changed through optional timeout variables.",
    "All report figures can be redrawn with python research/report_figures/make_figures.py.",
  ], AlignmentType.LEFT),
  h2("Appendix D"),
  h3("D.1 Starting the System"),
  ...step([
    "Run python research/build_dataset.py one time; it writes data/rhyme_textvqa.db and all page images.",
    "Launch the service with cd backend && uvicorn main:app --host 127.0.0.1 --port 8000. The first launch is slower because the EasyOCR weights are loaded.",
    "Launch the page with cd frontend && npm install && npm run dev and browse to http://127.0.0.1:5173.",
  ]),
  para("Before anything is opened, the browser shows the general document mode screen of Figure D.1."),
  ...figure("fig_ui_home.png", "Figure D.1", "What the browser shows on launch, in the general document mode, when no file has been loaded yet."),
  h3("D.2 Reading a Rhyme in Kids Mode"),
  ...step([
    "Turn on “Kids rhyme mode” in the sidebar; twelve rhyme books are listed.",
    "Choose a title. Its first page appears with word outlines and dashed picture outlines, and Prev and Next move between pages.",
    "Touch a word or a picture. It is outlined, lines run to the words it relates to, and the right-hand panel shows six neighbours with SCP, TSS and VA values.",
    "The explanation for the child is printed under that list. It comes from the offline template when no key is set and from the explanation service when one is.",
    "If the lines clutter the page, turn off “relation graph”.",
  ]),
  h3("D.3 Exploring an Uploaded Document"),
  ...step([
    "With kids mode off, press “Add document” or drag a JPG, PNG or PDF onto the upload box.",
    "Processing takes a moment: PDFs that already contain text are read as they are, and everything else is passed to EasyOCR.",
    "Touching a word lists the six words nearest to it and an explanation made from them.",
  ]),
  h3("D.4 Troubleshooting"),
  ...bullets([
    "**No rhymes appear.** The database has not been built; run python research/build_dataset.py and start the backend again.",
    "**Every explanation sounds the same.** Either no key is set or the service missed its deadline, and in both cases the template is what should appear.",
    "**Taps do nothing.** Make sure the backend is listening on port 8000; the page sends requests to http://127.0.0.1:8000 unless VITE_API_BASE_URL says otherwise.",
  ]),
  h2("Appendix E"),
  h3("E.1 Rhymes in RhymeTextVQA"),
  para("Below are the twelve public-domain rhymes exactly as they are stored in research/dataset/public_rhymes.py. They are reproduced as data and are not the authors' own text.", { after: 120 }),
  ...EXTRA.rhyme_texts.flatMap((r) => [
    new Paragraph({ keepNext: true, spacing: { before: 120, after: 40, line: 260 }, children: [new TextRun({ text: r.title, font: FONT, size: 22, bold: true })] }),
    ...r.lines.map(
      (l, i) =>
        new Paragraph({
          keepNext: i < r.lines.length - 1,
          indent: { left: 400 },
          spacing: { after: i === r.lines.length - 1 ? 80 : 0, line: 260 },
          children: [new TextRun({ text: l, font: FONT, size: 22, italics: true })],
        })
    ),
  ]),
  h2("Appendix F"),
  h3("F.1 Offline Explanations"),
  para(
    `When no language model is reachable, kids mode answers a picture tap with a stored template. Table F.1 lists what fallback_rhyme_kids_explanation returns for every illustration on the opening page of each rhyme. A word tap gets a sentence of the same kind, for instance: “${EXTRA.word_explanation_example}”`
  ),
  ...table(
    "Table F.1",
    `Template explanation given offline for all ${EXTRA.object_explanations.length} picture objects on the opening page of every rhyme.`,
    ["Rhyme", "Object", "Explanation shown to the child"],
    EXTRA.object_explanations.map((e) => [e.rhyme, e.object, e.text]),
    { widths: [0.22, 0.13, 0.65], size: 18, leftAll: true }
  ),
  para(
    "Table F.1 exposes two flaws in the templates. Hints are pasted in with no article, which gives phrases such as “it over moon” and “it on bed”, and an object that has no hint is described only as “in the picture”. Section 7.3 records both."
  ),
  h2("Appendix G"),
  h3("G.1 Per-Run Training Log"),
  para("Each of the training runs that the Chapter 6 averages are built from has one row in Table G.1."),
  ...table(
    "Table G.1",
    "All training runs, with VQA accuracy and ANLS in %. Validation during training was computed in batches of 32 and the evaluation script used batches of 4.",
    ["Configuration", "Seed", "Epochs", "Val (train)", "Val (eval)", "Test acc.", "Test ANLS"],
    runLog,
    { widths: [0.28, 0.09, 0.1, 0.13, 0.13, 0.13, 0.14], size: 18, separators: [3, 6, 9, 12, 15] }
  ),
];

// ================================================================== DOCUMENT
const footer = (show) =>
  new Footer({
    children: show
      ? [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ font: FONT, size: 20, children: [PageNumber.CURRENT] })] })]
      : [new Paragraph({ children: [] })],
  });
const header = new Header({
  children: [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: "Tap2Explain: Context-Aware Rhyme Book Understanding", font: FONT, size: 16, italics: true, color: "666666" })],
    }),
  ],
});
const page = (pageNumbers) => ({
  page: {
    size: { width: PAGE_W, height: PAGE_H },
    margin: { top: M_TOP, bottom: M_BOTTOM, left: M_LEFT, right: M_RIGHT },
    pageNumbers,
  },
});

const doc = new Document({
  creator: STUDENTS.map((s) => s.name).join(", "),
  title: "Tap2Explain BCSE497J Project Report",
  features: { updateFields: true },
  styles: {
    default: { document: { run: { font: FONT, size: 24 }, paragraph: { spacing: { line: 360 } } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 32, bold: true, color: "000000" }, paragraph: { outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 26, bold: true, color: "000000" }, paragraph: { outlineLevel: 1 } },
      { id: "Heading3", name: "Heading 3", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 24, bold: true, color: "000000" }, paragraph: { outlineLevel: 2 } },
      { id: "FrontTitle", name: "Front Title", basedOn: "Normal", run: { font: FONT, size: 28, bold: true } },
      { id: "FigureCaption", name: "Figure Caption", basedOn: "Normal", quickFormat: true, run: { font: FONT, size: 22 }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 60, after: 280, line: 276 } } },
      { id: "TableCaption", name: "Table Caption", basedOn: "Normal", quickFormat: true, run: { font: FONT, size: 22 }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 200, after: 100, line: 276 } } },
      { id: "ListingCaption", name: "Listing Caption", basedOn: "Normal", run: { font: FONT, size: 21 }, paragraph: { spacing: { before: 160, after: 60, line: 260 } } },
      { id: "FigureNote", name: "Figure Note", basedOn: "Normal", run: { font: FONT, size: 20 }, paragraph: { alignment: AlignmentType.CENTER, spacing: { after: 280, line: 260 }, indent: { left: 360, right: 360 } } },
      // Entries of the Contents, List of Figures and List of Tables fields.
      { id: "TOC1", name: "toc 1", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 22 }, paragraph: { spacing: { before: 60, after: 40, line: 276 } } },
      { id: "TOC2", name: "toc 2", basedOn: "Normal", next: "Normal", run: { font: FONT, size: 22 }, paragraph: { indent: { left: 360 }, spacing: { after: 20, line: 276 } } },
    ],
  },
  numbering: {
    config: [
      { reference: "bullets", levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 640, hanging: 320 } } } }] },
      { reference: "numbers", levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 640, hanging: 360 } } } }] },
    ],
  },
  sections: [
    { properties: page(), footers: { default: footer(false) }, children: [...cover, ...titlePage] },
    {
      properties: page({ start: 1, formatType: NumberFormat.LOWER_ROMAN }),
      footers: { default: footer(true) },
      children: [...declaration, ...certificate, ...abstract, ...ack, ...contents, ...listFigures, ...listTables, ...acronyms],
    },
    {
      properties: page({ start: 1, formatType: NumberFormat.DECIMAL }),
      headers: { default: header },
      footers: { default: footer(true) },
      children: [...ch1, ...ch2, ...ch3, ...ch4, ...ch5, ...ch6, ...ch7, ...references, ...appendix],
    },
  ],
});

fs.writeFileSync(OUT, await Packer.toBuffer(doc));
console.log("Wrote", OUT);
