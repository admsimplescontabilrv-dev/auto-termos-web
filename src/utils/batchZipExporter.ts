import html2pdf from 'html2pdf.js';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import { PDFDocument } from 'pdf-lib';
import DOMPurify from 'dompurify';

export interface BatchExportLayoutOptions {
  useAbnt: boolean;
  noLetterhead: boolean;
  letterheadUrl?: string;
}

export interface CompanyExportItem {
  companyName: string;
  cnpj?: string;
  employeeCount: number;
  htmlContent: string;
}

export function sanitizeFileName(name: string): string {
  return name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

const IFRAME_BASE_CSS = `
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff;
    color: #000000;
    font-family: Georgia, "Times New Roman", Times, serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc-content {
    color: #000000;
    font-family: Georgia, "Times New Roman", Times, serif;
    font-size: 10.5pt;
    line-height: 1.5;
    text-align: justify;
  }
  .doc-content h2 {
    font-size: 11pt;
    font-weight: 700;
    margin: 0 0 6px 0;
    padding: 0;
    line-height: 1.4;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: #000000;
  }
  .doc-content h3 {
    font-size: 10.5pt;
    font-weight: 700;
    margin: 0 0 2px 0;
    padding: 0;
    line-height: 1.4;
    color: #000000;
  }
  .doc-content p {
    margin: 0 0 4px 0;
    padding: 0;
    line-height: 1.5;
    font-size: 10.5pt;
    color: #000000;
  }
  .doc-content br {
    display: block;
    content: "";
    margin: 3px 0;
  }
  .doc-content ul, .doc-content ol {
    margin: 2px 0 6px 0;
    padding-left: 25px;
  }
  .doc-content li {
    margin: 0 0 2px 0;
    padding: 0;
    line-height: 1.45;
    font-size: 10.5pt;
  }
  .doc-content div[style*="text-align: center"] p {
    margin-bottom: 1px;
  }
  .doc-content table {
    width: 100%;
    border-collapse: collapse;
    color: #000000;
  }
  .doc-content th, .doc-content td {
    border: 1px solid #000000;
    color: #000000;
  }
`;

function createIsolatedRenderIframe(): Promise<{
  iframe: HTMLIFrameElement;
  doc: Document;
  mount: HTMLDivElement;
}> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.left = '-10000px';
    iframe.style.top = '0';
    iframe.style.width = '794px';
    iframe.style.height = '1123px';
    iframe.style.border = 'none';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';

    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      reject(new Error('Não foi possível inicializar o ambiente isolado de PDF.'));
      return;
    }

    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${IFRAME_BASE_CSS}</style></head><body><div id="render-mount"></div></body></html>`);
    doc.close();

    const mount = doc.getElementById('render-mount') as HTMLDivElement;
    resolve({ iframe, doc, mount });
  });
}

async function renderSinglePageToPdfBuffer(
  mount: HTMLDivElement,
  pageHtml: string,
  options: BatchExportLayoutOptions
): Promise<ArrayBuffer> {
  const paddingCss = options.useAbnt ? '30mm 20mm 20mm 30mm' : '72mm 25mm 50mm 25mm';
  const showLetterhead = !options.noLetterhead && Boolean(options.letterheadUrl);

  const sanitized = DOMPurify.sanitize(pageHtml.trim() || '&nbsp;');

  mount.innerHTML = `
    <div id="a4-page" style="width: 210mm; height: 296.5mm; position: relative; overflow: hidden; background-color: #ffffff; color: #000000;">
      ${
        showLetterhead
          ? `<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 0; background-image: url('${options.letterheadUrl}'); background-size: 100% 100%; background-position: center; background-repeat: no-repeat;"></div>`
          : ''
      }
      <div style="position: relative; z-index: 10; width: 100%; height: 100%; padding: ${paddingCss}; display: flex; flex-direction: column;">
        <div class="doc-content" style="flex: 1;">
          ${sanitized}
        </div>
      </div>
    </div>
  `;

  const pageEl = mount.querySelector('#a4-page') as HTMLElement;

  const pdfArrayBuffer: ArrayBuffer = await html2pdf()
    .set({
      margin: 0,
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      },
      jsPDF: {
        unit: 'mm',
        format: 'a4',
        orientation: 'portrait',
      },
    })
    .from(pageEl)
    .outputPdf('arraybuffer');

  return pdfArrayBuffer;
}

/**
 * Renders an entire company's consolidated multi-page HTML into a single A4 PDF
 * by rendering each [QUEBRA] page independently and merging via pdf-lib (avoids canvas height limits).
 */
export async function generateCompanyConsolidatedPdf(
  htmlContent: string,
  options: BatchExportLayoutOptions,
  onPageDone?: (pageIndex: number, totalPages: number) => void
): Promise<Uint8Array> {
  const pages = htmlContent
    .split(/<[^>]*>\s*\[QUEBRA\]\s*<\/[^>]*>|\[QUEBRA\]/i)
    .map((p) => p.trim())
    .filter((p) => p !== '');

  const mergedPdf = await PDFDocument.create();
  const { iframe, mount } = await createIsolatedRenderIframe();

  try {
    for (let i = 0; i < pages.length; i++) {
      const singlePdfBuffer = await renderSinglePageToPdfBuffer(mount, pages[i], options);
      const singleDoc = await PDFDocument.load(singlePdfBuffer);
      // Always take the first page (guards against sub-pixel extra blank page)
      const [copiedPage] = await mergedPdf.copyPages(singleDoc, [0]);
      mergedPdf.addPage(copiedPage);

      if (onPageDone) {
        onPageDone(i + 1, pages.length);
      }
    }
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }

  return await mergedPdf.save();
}

/**
 * Generates 1 consolidated A4 PDF per company and downloads a single ZIP file.
 */
export async function exportCompaniesBatchToZip(
  companies: CompanyExportItem[],
  options: BatchExportLayoutOptions & {
    docPrefix: string;
    zipFileName?: string;
  },
  onProgress?: (info: {
    companyIndex: number;
    totalCompanies: number;
    companyName: string;
    page: number;
    totalPages: number;
  }) => void
): Promise<void> {
  const zip = new JSZip();
  const usedNames = new Set<string>();

  for (let cIdx = 0; cIdx < companies.length; cIdx++) {
    const comp = companies[cIdx];
    const pdfBytes = await generateCompanyConsolidatedPdf(
      comp.htmlContent,
      options,
      (page, totalPages) => {
        if (onProgress) {
          onProgress({
            companyIndex: cIdx + 1,
            totalCompanies: companies.length,
            companyName: comp.companyName,
            page,
            totalPages,
          });
        }
      }
    );

    const baseName = sanitizeFileName(`${options.docPrefix} - ${comp.companyName}`);
    let fileName = `${baseName}.pdf`;
    let suffix = 2;
    while (usedNames.has(fileName.toLowerCase())) {
      fileName = `${baseName} (${suffix}).pdf`;
      suffix++;
    }
    usedNames.add(fileName.toLowerCase());

    zip.file(fileName, pdfBytes);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const finalZipName = sanitizeFileName(
    options.zipFileName || `${options.docPrefix} - Lote por Empresa`
  );
  saveAs(zipBlob, `${finalZipName}.zip`);
}
