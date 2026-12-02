/**
 * A design as a PDF (docs/designstudio.md, "Getting a file"): a page of the file for each page of the design, each
 * holding that page's picture at its real size, so it prints as big as it was made. With print edges, the picture
 * runs an eighth of an inch past the cut on every side and marks show where to cut, as a print shop asks.
 *
 * It names no PDF writer: whoever makes the file hands theirs over (pdf-lib, in the browser's Download and in the
 * worker's drawer), so there's one way a design becomes a PDF and core stays free of the writer. Browser-safe and
 * pure.
 */
import {
  pdfPageOf,
  POINTS_PER_INCH,
  PRINT_BLEED_IN,
  PRINT_MARK_IN,
  type DesignMeasure,
} from './sizes';

interface PdfImage {
  readonly width: number;
  readonly height: number;
}
interface PdfPage {
  drawImage(image: PdfImage, at: { x: number; y: number; width: number; height: number }): void;
  drawLine(line: {
    start: { x: number; y: number };
    end: { x: number; y: number };
    thickness: number;
    color: unknown;
  }): void;
  setTrimBox(x: number, y: number, width: number, height: number): void;
  setBleedBox(x: number, y: number, width: number, height: number): void;
}
interface PdfDocument {
  embedJpg(bytes: Uint8Array): Promise<PdfImage>;
  embedPng(bytes: Uint8Array): Promise<PdfImage>;
  addPage(size: [number, number]): PdfPage;
  setTitle(title: string): void;
  setCreator(creator: string): void;
  setProducer(producer: string): void;
  save(): Promise<Uint8Array>;
}
/** The PDF writer, as far as this file needs to know one: pdf-lib's own. */
export interface PdfWriter {
  readonly PDFDocument: { create(): Promise<PdfDocument> };
  rgb(red: number, green: number, blue: number): unknown;
}

/** One page's picture. With print edges it already runs past the cut by the bleed on every side. */
export interface PdfPagePicture {
  readonly bytes: Uint8Array;
  readonly type: 'image/png' | 'image/jpeg';
  /** This page's own size, when it isn't the design's. */
  readonly size?: DesignMeasure;
}

/** How far a cut mark stops short of the picture, in points, so it never touches it. */
const MARK_GAP = 3;

export async function designPdf(
  writer: PdfWriter,
  input: {
    readonly name: string;
    readonly size: DesignMeasure;
    readonly pages: readonly PdfPagePicture[];
    /** Print edges: each picture runs past the cut, and marks show where to cut. */
    readonly edges?: boolean;
  },
): Promise<Uint8Array> {
  const bleed = input.edges ? PRINT_BLEED_IN * POINTS_PER_INCH : 0;
  const mark = input.edges ? PRINT_MARK_IN * POINTS_PER_INCH : 0;
  const edge = bleed + mark;
  const pdf = await writer.PDFDocument.create();
  pdf.setTitle(input.name);
  pdf.setCreator('HandsFreeOS Design Studio');
  pdf.setProducer('HandsFreeOS');
  const ink = writer.rgb(0, 0, 0);
  for (const picture of input.pages) {
    const trim = pdfPageOf(picture.size ?? input.size);
    const image =
      picture.type === 'image/png'
        ? await pdf.embedPng(picture.bytes)
        : await pdf.embedJpg(picture.bytes);
    const page = pdf.addPage([trim.width + 2 * edge, trim.height + 2 * edge]);
    page.drawImage(image, {
      x: mark,
      y: mark,
      width: trim.width + 2 * bleed,
      height: trim.height + 2 * bleed,
    });
    if (!input.edges) continue;
    page.setTrimBox(edge, edge, trim.width, trim.height);
    page.setBleedBox(mark, mark, trim.width + 2 * bleed, trim.height + 2 * bleed);
    // Two marks at each corner of the cut, out in the margin: one across, one up and down.
    for (const x of [edge, edge + trim.width])
      for (const y of [edge, edge + trim.height]) {
        const out = x === edge ? 0 : trim.width + 2 * edge;
        const up = y === edge ? 0 : trim.height + 2 * edge;
        const stopX = x === edge ? mark - MARK_GAP : x + bleed + MARK_GAP;
        const stopY = y === edge ? mark - MARK_GAP : y + bleed + MARK_GAP;
        page.drawLine({ start: { x: out, y }, end: { x: stopX, y }, thickness: 0.5, color: ink });
        page.drawLine({ start: { x, y: up }, end: { x, y: stopY }, thickness: 0.5, color: ink });
      }
  }
  return pdf.save();
}
