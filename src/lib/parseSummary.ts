/*
 * Copyright © 2026 Ritwik Balo. All rights reserved.
 * https://github.com/ourbee
 */

import { extractPdfText } from './pdfText';
import { linesToSessions } from './summaryCore';
import type { SummaryParseResult } from './summaryCore';

export { linesToSessions } from './summaryCore';
export type { SummaryParseResult } from './summaryCore';

export async function parseSummaryPdf(data: ArrayBuffer): Promise<SummaryParseResult> {
  const pages = await extractPdfText(data);
  const lines = pages.flatMap((p) => p.lines);
  if (lines.length < 3) throw new Error('NO_TEXT_LAYER');
  return linesToSessions(lines);
}
