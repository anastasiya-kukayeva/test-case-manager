import mammoth from 'mammoth';
import {
  parseRegressionReportConclusions,
  parseRegressionReportHtml,
  type ParsedRegressionReportCase,
} from '@/infrastructure/import/parseRegressionReportHtml';

export type ImportedRegressionReport = {
  cases: ParsedRegressionReportCase[];
  /** Null when the file has no «Выводы и рекомендации» heading. */
  conclusions: string | null;
};

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}

/** Read a regression-report .docx and return one case per table row. */
export async function importRegressionReportFromDocxBuffer(
  buffer: ArrayBuffer,
): Promise<ImportedRegressionReport> {
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return {
    cases: parseRegressionReportHtml(result.value),
    conclusions: parseRegressionReportConclusions(result.value),
  };
}

export async function importRegressionReportFromDocxBase64(
  base64: string,
): Promise<ImportedRegressionReport> {
  return importRegressionReportFromDocxBuffer(base64ToArrayBuffer(base64));
}
