import JSZip from 'jszip';
import { PDFDocument, StandardFonts, rgb, PDFFont, PDFPage } from 'pdf-lib';

export type TipoDesligamento =
  | 'pedido_com_aviso'
  | 'pedido_sem_aviso'
  | 'empresa_com_aviso'
  | 'empresa_sem_aviso';

export type OpcaoReducaoArt488 = '' | '2_horas' | '7_dias';

export interface DadosDesligamento {
  tipo: TipoDesligamento;
  empresaNome: string;
  empresaCnpj: string;
  empregadoNome: string;
  empregadoCpf: string;
  empregadoCargo: string;
  cidadeUf: string;
  dataDocumento: string; // YYYY-MM-DD ou vazio
  dataDesligamento?: string; // YYYY-MM-DD ou vazio
  opcaoReducao: OpcaoReducaoArt488;
}

export interface DocumentoEstruturado {
  fileNameBase: string;
  titulo: string;
  subtitulo?: string;
  cabecalhoLinhas: { label: string; valor: string }[];
  paragrafos: string[];
  opcoes?: { marcado: boolean; texto: string }[];
  paragrafosPosOpcoes?: string[];
  localData: string;
  assinaturas: { titulo: string; detalhe?: string }[];
  incluirTestemunhas?: boolean;
  rodape?: string;
}

const MESES_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

export function formatarDataBR(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) return '____/____/________';
  const [ano, mes, dia] = iso.trim().split('-');
  return `${dia}/${mes}/${ano}`;
}

export function formatarDataExtenso(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso.trim())) {
    return '____ de __________________ de ________';
  }
  const [ano, mes, dia] = iso.trim().split('-');
  const mesIdx = parseInt(mes, 10) - 1;
  const mesNome = MESES_PT[mesIdx] || mes;
  return `${parseInt(dia, 10)} de ${mesNome} de ${ano}`;
}

function preencherOuLinha(valor: string, tamanho = 32): string {
  const limpo = (valor || '').trim();
  return limpo ? limpo : '_'.repeat(tamanho);
}

export function calcularPeriodoAvisoPrevio(dataAssinaturaIso?: string): {
  inicio: string;
  termino: string;
} {
  if (!dataAssinaturaIso || !/^\d{4}-\d{2}-\d{2}$/.test(dataAssinaturaIso.trim())) {
    return { inicio: '____/____/________', termino: '____/____/________' };
  }
  const [ano, mes, dia] = dataAssinaturaIso.trim().split('-').map(Number);
  const dtInicio = new Date(ano, mes - 1, dia + 1);
  const dtTermino = new Date(ano, mes - 1, dia + 30);
  const fmt = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  return { inicio: fmt(dtInicio), termino: fmt(dtTermino) };
}

export function montarDocumentoDesligamento(dados: DadosDesligamento): DocumentoEstruturado {
  const empNome = preencherOuLinha(dados.empresaNome, 36);
  const empCnpj = preencherOuLinha(dados.empresaCnpj, 22);
  const funcNome = preencherOuLinha(dados.empregadoNome, 36);
  const funcCpf = preencherOuLinha(dados.empregadoCpf, 18);
  const funcCargo = preencherOuLinha(dados.empregadoCargo, 24);
  const cidade = (dados.cidadeUf || '').trim() || 'Rio Verde/GO';
  const localData = `${cidade}, ${formatarDataExtenso(dados.dataDocumento)}.`;
  const periodoAviso = calcularPeriodoAvisoPrevio(dados.dataDocumento);

  const slugNome = (dados.empregadoNome || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  const sufixo = slugNome ? `_${slugNome}` : '';

  if (dados.tipo === 'pedido_com_aviso') {
    const dtInicio = periodoAviso.inicio;
    const dtTermino = periodoAviso.termino;
    return {
      fileNameBase: `Pedido_de_Demissao_Com_Aviso_Previo${sufixo}`,
      titulo: 'PEDIDO DE DEMISSÃO',
      subtitulo: 'COM CUMPRIMENTO DE AVISO PRÉVIO',
      cabecalhoLinhas: [
        { label: 'À Empresa:', valor: empNome },
        { label: 'CNPJ:', valor: empCnpj },
      ],
      paragrafos: [
        `Eu, ${funcNome}, inscrito(a) no CPF sob o nº ${funcCpf}, ocupante do cargo/função de ${funcCargo}, venho, por meio deste instrumento, comunicar formalmente, por livre e espontânea vontade, o meu PEDIDO DE DEMISSÃO do contrato de trabalho mantido com esta empresa, por motivos de ordem pessoal.`,
        `Declaro, nos termos do art. 487 da Consolidação das Leis do Trabalho (CLT), que cumprirei integralmente o aviso prévio trabalhado de 30 (trinta) dias, com início em ${dtInicio} e término previsto para ${dtTermino}, data em que encerrarei minhas atividades laborais.`,
        `Solicito que sejam adotadas as providências legais cabíveis para a formalização da rescisão contratual, realização do exame demissional e quitação das verbas rescisórias dentro do prazo previsto em lei.`,
        `Por ser expressão da verdade, firmo o presente pedido em 2 (duas) vias de igual teor e forma.`,
      ],
      localData,
      assinaturas: [
        {
          titulo: 'Empregado(a)',
          detalhe: dados.empregadoNome.trim()
            ? `${dados.empregadoNome.trim()}${dados.empregadoCpf.trim() ? ` — CPF: ${dados.empregadoCpf.trim()}` : ''}`
            : 'Assinatura do(a) Empregado(a)',
        },
        {
          titulo: 'Ciente do Empregador',
          detalhe: dados.empresaNome.trim() ? dados.empresaNome.trim() : 'Carimbo / Assinatura da Empresa',
        },
      ],
    };
  }

  if (dados.tipo === 'pedido_sem_aviso') {
    const dtDeslig = formatarDataBR(dados.dataDesligamento || dados.dataDocumento);
    return {
      fileNameBase: `Pedido_de_Demissao_Sem_Aviso_Previo${sufixo}`,
      titulo: 'PEDIDO DE DEMISSÃO',
      subtitulo: 'SEM CUMPRIMENTO DE AVISO PRÉVIO (DESLIGAMENTO IMEDIATO)',
      cabecalhoLinhas: [
        { label: 'À Empresa:', valor: empNome },
        { label: 'CNPJ:', valor: empCnpj },
      ],
      paragrafos: [
        `Eu, ${funcNome}, inscrito(a) no CPF sob o nº ${funcCpf}, ocupante do cargo/função de ${funcCargo}, venho, por meio deste instrumento, comunicar formalmente, por livre e espontânea vontade, o meu PEDIDO DE DEMISSÃO em caráter imediato do contrato de trabalho mantido com esta empresa, com desligamento a partir de ${dtDeslig}, por motivos de ordem pessoal.`,
        `Informo que não cumprirei o período de aviso prévio, declarando estar plenamente ciente de que, nos termos do art. 487, § 2º, da Consolidação das Leis do Trabalho (CLT), a falta de aviso prévio por parte do empregado confere ao empregador o direito de descontar os salários correspondentes ao prazo respectivo nas verbas rescisórias, salvo dispensa expressa pelo empregador.`,
        `Por ser expressão da verdade, firmo o presente documento em 2 (duas) vias de igual teor e forma.`,
      ],
      localData,
      assinaturas: [
        {
          titulo: 'Empregado(a)',
          detalhe: dados.empregadoNome.trim()
            ? `${dados.empregadoNome.trim()}${dados.empregadoCpf.trim() ? ` — CPF: ${dados.empregadoCpf.trim()}` : ''}`
            : 'Assinatura do(a) Empregado(a)',
        },
        {
          titulo: 'Ciente do Empregador',
          detalhe: dados.empresaNome.trim() ? dados.empresaNome.trim() : 'Carimbo / Assinatura da Empresa',
        },
      ],
    };
  }

  if (dados.tipo === 'empresa_com_aviso') {
    const dtInicio = periodoAviso.inicio;
    const dtTermino = periodoAviso.termino;
    return {
      fileNameBase: `Aviso_Previo_Empregador_Trabalhado${sufixo}`,
      titulo: 'AVISO PRÉVIO DO EMPREGADOR',
      subtitulo: 'DISPENSA SEM JUSTA CAUSA — CUMPRIMENTO DE AVISO PRÉVIO TRABALHADO',
      cabecalhoLinhas: [
        { label: 'Empregador:', valor: `${empNome}   |   CNPJ: ${empCnpj}` },
        { label: 'Empregado(a):', valor: `${funcNome}   |   CPF: ${funcCpf}` },
        { label: 'Cargo/Função:', valor: funcCargo },
      ],
      paragrafos: [
        `Pelo presente instrumento, comunicamos a Vossa Senhoria que não mais convindo a esta empresa manter o seu contrato de trabalho, vimos notificá-lo(a) da rescisão contratual sem justa causa, nos termos do art. 487 da Consolidação das Leis do Trabalho (CLT).`,
        `O aviso prévio será trabalhado, com início em ${dtInicio} e término previsto para ${dtTermino}, período no qual deverá comparecer normalmente ao trabalho para o desempenho de suas atividades.`,
        `Nos termos do art. 488 da CLT, durante o cumprimento do aviso prévio trabalhado, Vossa Senhoria deverá assinalar abaixo sua opção de redução da jornada de trabalho, sem prejuízo do salário integral:`,
      ],
      opcoes: [
        {
          marcado: dados.opcaoReducao === '2_horas',
          texto: 'Redução de 2 (duas) horas diárias na jornada normal de trabalho durante todo o prazo do aviso prévio.',
        },
        {
          marcado: dados.opcaoReducao === '7_dias',
          texto: 'Faltar ao serviço por 7 (sete) dias corridos ao final do prazo do aviso prévio.',
        },
      ],
      paragrafosPosOpcoes: [
        `Solicitamos o ciente na segunda via deste comunicado, bem como o comparecimento para realização do exame médico demissional e formalização da rescisão contratual no prazo legal.`,
      ],
      localData,
      assinaturas: [
        {
          titulo: 'Empregador',
          detalhe: dados.empresaNome.trim() ? dados.empresaNome.trim() : 'Carimbo / Assinatura da Empresa',
        },
        {
          titulo: 'Ciente do(a) Empregado(a)',
          detalhe: dados.empregadoNome.trim() ? dados.empregadoNome.trim() : 'Assinatura do(a) Empregado(a)',
        },
      ],
      incluirTestemunhas: true,
      rodape: '(  ) Assinou   —   (  ) Recusou-se a assinar',
    };
  }

  // empresa_sem_aviso
  const dtDeslig = formatarDataBR(dados.dataDesligamento || dados.dataDocumento);
  return {
    fileNameBase: `Aviso_Previo_Empregador_Indenizado${sufixo}`,
    titulo: 'AVISO PRÉVIO DO EMPREGADOR',
    subtitulo: 'DISPENSA SEM JUSTA CAUSA — AVISO PRÉVIO INDENIZADO (SEM CUMPRIMENTO)',
    cabecalhoLinhas: [
      { label: 'Empregador:', valor: `${empNome}   |   CNPJ: ${empCnpj}` },
      { label: 'Empregado(a):', valor: `${funcNome}   |   CPF: ${funcCpf}` },
      { label: 'Cargo/Função:', valor: funcCargo },
    ],
    paragrafos: [
      `Pelo presente instrumento, comunicamos a Vossa Senhoria que não mais convindo a esta empresa manter o seu contrato de trabalho, vimos notificá-lo(a) da rescisão contratual sem justa causa, com desligamento imediato a partir de ${dtDeslig}, nos termos do art. 487, § 1º, da Consolidação das Leis do Trabalho (CLT).`,
      `O aviso prévio será integralmente indenizado pelo empregador, ficando Vossa Senhoria dispensado(a) do comparecimento e da prestação de serviços a partir desta data, assegurada a projeção legal do aviso prévio proporcional ao tempo de serviço (Lei nº 12.506/2011) para todos os efeitos rescisórios.`,
      `O pagamento das verbas rescisórias e a entrega dos documentos comprobatórios da extinção do contrato de trabalho ocorrerão no prazo legal de até 10 (dez) dias contados do término do contrato, nos termos do art. 477, § 6º, da CLT.`,
      `Solicitamos o ciente na segunda via deste comunicado e o comparecimento para a realização do exame médico demissional conforme orientação da empresa.`,
    ],
    localData,
    assinaturas: [
      {
        titulo: 'Empregador',
        detalhe: dados.empresaNome.trim() ? dados.empresaNome.trim() : 'Carimbo / Assinatura da Empresa',
      },
      {
        titulo: 'Ciente do(a) Empregado(a)',
        detalhe: dados.empregadoNome.trim() ? dados.empregadoNome.trim() : 'Assinatura do(a) Empregado(a)',
      },
    ],
    incluirTestemunhas: true,
    rodape: '(  ) Assinou   —   (  ) Recusou-se a assinar',
  };
}

// ============================================================================
// GERADOR WORD (.DOCX) VIA JSZIP (OFFICE OPEN XML VÁLIDO)
// ============================================================================

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function xmlParagraph(
  runsXml: string,
  opts: { align?: 'left' | 'center' | 'both' | 'right'; spaceBefore?: number; spaceAfter?: number; line?: number } = {}
): string {
  const jc = opts.align ? `<w:jc w:val="${opts.align}"/>` : '';
  const sb = opts.spaceBefore !== undefined ? ` w:before="${opts.spaceBefore}"` : '';
  const sa = opts.spaceAfter !== undefined ? ` w:after="${opts.spaceAfter}"` : ' w:after="160"';
  const ln = opts.line !== undefined ? ` w:line="${opts.line}" w:lineRule="auto"` : ' w:line="276" w:lineRule="auto"';
  return `<w:p><w:pPr>${jc}<w:spacing${sb}${sa}${ln}/></w:pPr>${runsXml}</w:p>`;
}

function xmlRun(text: string, opts: { bold?: boolean; italic?: boolean; sizeHalfPt?: number; color?: string } = {}): string {
  const b = opts.bold ? '<w:b/><w:bCs/>' : '';
  const i = opts.italic ? '<w:i/><w:iCs/>' : '';
  const sz = opts.sizeHalfPt ?? 22; // 11pt default
  const color = opts.color ? `<w:color w:val="${opts.color}"/>` : '';
  return `<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>${b}${i}${color}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/></w:rPr><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r>`;
}

function xmlSignatureTable(cols: { lines: string[] }[]): string {
  const cellWidth = Math.floor(9638 / cols.length); // ~17cm em twips
  const cellsXml = cols
    .map(
      (col) => `
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="${cellWidth}" w:type="dxa"/>
          <w:tcBorders>
            <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
          </w:tcBorders>
        </w:tcPr>
        ${col.lines
          .map((line, idx) =>
            xmlParagraph(xmlRun(line, { bold: idx === 1, sizeHalfPt: idx >= 2 ? 18 : 20 }), {
              align: 'center',
              spaceAfter: idx === col.lines.length - 1 ? 80 : 40,
              line: 240,
            })
          )
          .join('')}
      </w:tc>`
    )
    .join('');

  return `
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9638" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/>
          <w:right w:val="none"/><w:insideH w:val="none"/><w:insideV w:val="none"/>
        </w:tblBorders>
      </w:tblPr>
      <w:tr>${cellsXml}</w:tr>
    </w:tbl>`;
}

export async function gerarDocxDesligamento(doc: DocumentoEstruturado): Promise<Blob> {
  const parts: string[] = [];

  // Título
  parts.push(
    xmlParagraph(xmlRun(doc.titulo, { bold: true, sizeHalfPt: 28 }), {
      align: 'center',
      spaceBefore: 0,
      spaceAfter: doc.subtitulo ? 60 : 280,
    })
  );

  if (doc.subtitulo) {
    parts.push(
      xmlParagraph(xmlRun(doc.subtitulo, { bold: true, sizeHalfPt: 20, color: '334155' }), {
        align: 'center',
        spaceBefore: 0,
        spaceAfter: 300,
      })
    );
  }

  // Cabeçalho
  for (const linha of doc.cabecalhoLinhas) {
    parts.push(
      xmlParagraph(
        xmlRun(`${linha.label} `, { bold: true, sizeHalfPt: 22 }) +
          xmlRun(linha.valor, { sizeHalfPt: 22 }),
        { align: 'left', spaceAfter: 100 }
      )
    );
  }

  // Espaço após cabeçalho
  parts.push(xmlParagraph('', { spaceAfter: 120 }));

  // Parágrafos principais
  for (const p of doc.paragrafos) {
    parts.push(xmlParagraph(xmlRun(p, { sizeHalfPt: 22 }), { align: 'both', spaceAfter: 180 }));
  }

  // Opções (checkboxes)
  if (doc.opcoes && doc.opcoes.length > 0) {
    for (const op of doc.opcoes) {
      const marca = op.marcado ? '( X ) ' : '(   ) ';
      parts.push(
        xmlParagraph(
          xmlRun(marca, { bold: true, sizeHalfPt: 22 }) + xmlRun(op.texto, { sizeHalfPt: 22 }),
          { align: 'both', spaceAfter: 120 }
        )
      );
    }
  }

  // Parágrafos pós-opções
  if (doc.paragrafosPosOpcoes) {
    parts.push(xmlParagraph('', { spaceAfter: 60 }));
    for (const p of doc.paragrafosPosOpcoes) {
      parts.push(xmlParagraph(xmlRun(p, { sizeHalfPt: 22 }), { align: 'both', spaceAfter: 180 }));
    }
  }

  // Local e Data
  parts.push(
    xmlParagraph(xmlRun(doc.localData, { sizeHalfPt: 22 }), {
      align: 'left',
      spaceBefore: 240,
      spaceAfter: 480,
    })
  );

  // Assinaturas principais
  parts.push(
    xmlSignatureTable(
      doc.assinaturas.map((a) => ({
        lines: [
          '____________________________________',
          a.titulo,
          ...(a.detalhe ? [a.detalhe] : []),
        ],
      }))
    )
  );

  // Testemunhas (quando aplicável)
  if (doc.incluirTestemunhas) {
    parts.push(xmlParagraph('', { spaceAfter: 260 }));
    parts.push(
      xmlSignatureTable([
        {
          lines: [
            '____________________________________',
            'Testemunha 1',
            'Nome: ______________________________',
            'CPF: _______________________________',
          ],
        },
        {
          lines: [
            '____________________________________',
            'Testemunha 2',
            'Nome: ______________________________',
            'CPF: _______________________________',
          ],
        },
      ])
    );
  }

  if (doc.rodape) {
    parts.push(
      xmlParagraph(xmlRun(doc.rodape, { sizeHalfPt: 20, color: '334155' }), {
        align: 'center',
        spaceBefore: 320,
        spaceAfter: 0,
      })
    );
  }

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

// ============================================================================
// GERADOR PDF VETORIAL (A4 EXATO) VIA PDF-LIB
// ============================================================================

function sanitizeWinAnsi(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013/g, '-')
    .replace(/\u2014/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u00A0/g, ' ')
    // Remove qualquer caractere fora de WinAnsi básico/estendido suportado
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = sanitizeWinAnsi(text);
  const words = safe.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

function drawJustifiedLine(
  page: PDFPage,
  line: string,
  x: number,
  y: number,
  maxWidth: number,
  font: PDFFont,
  fontSize: number,
  isLastLine: boolean
) {
  const words = line.split(' ').filter(Boolean);
  if (isLastLine || words.length <= 1) {
    page.drawText(line, { x, y, size: fontSize, font, color: rgb(0.08, 0.08, 0.08) });
    return;
  }
  const textWithoutSpaces = words.reduce((acc, w) => acc + font.widthOfTextAtSize(w, fontSize), 0);
  const extraSpace = (maxWidth - textWithoutSpaces) / (words.length - 1);
  if (extraSpace > fontSize * 1.5 || extraSpace < 0) {
    page.drawText(line, { x, y, size: fontSize, font, color: rgb(0.08, 0.08, 0.08) });
    return;
  }
  let cursorX = x;
  for (let i = 0; i < words.length; i++) {
    page.drawText(words[i], { x: cursorX, y, size: fontSize, font, color: rgb(0.08, 0.08, 0.08) });
    cursorX += font.widthOfTextAtSize(words[i], fontSize) + extraSpace;
  }
}

export async function gerarPdfDesligamento(doc: DocumentoEstruturado): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4 exato em pt
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const marginX = 56.7; // 2cm
  const pageWidth = page.getWidth();
  const maxWidth = pageWidth - marginX * 2;
  let y = 785;

  // Título centralizado
  const tituloSafe = sanitizeWinAnsi(doc.titulo);
  const tituloW = fontBold.widthOfTextAtSize(tituloSafe, 14);
  page.drawText(tituloSafe, {
    x: (pageWidth - tituloW) / 2,
    y,
    size: 14,
    font: fontBold,
    color: rgb(0.05, 0.05, 0.05),
  });
  y -= 18;

  if (doc.subtitulo) {
    const subSafe = sanitizeWinAnsi(doc.subtitulo);
    const subLines = wrapText(subSafe, fontBold, 10, maxWidth);
    for (const sl of subLines) {
      const sw = fontBold.widthOfTextAtSize(sl, 10);
      page.drawText(sl, {
        x: (pageWidth - sw) / 2,
        y,
        size: 10,
        font: fontBold,
        color: rgb(0.25, 0.3, 0.38),
      });
      y -= 14;
    }
  }

  y -= 14;

  // Linha divisória sutil
  page.drawLine({
    start: { x: marginX, y: y + 6 },
    end: { x: pageWidth - marginX, y: y + 6 },
    thickness: 0.7,
    color: rgb(0.75, 0.78, 0.82),
  });
  y -= 10;

  // Cabeçalho
  for (const linha of doc.cabecalhoLinhas) {
    const labelSafe = sanitizeWinAnsi(`${linha.label} `);
    const fullSafe = sanitizeWinAnsi(`${linha.label} ${linha.valor}`);
    const wrapped = wrapText(fullSafe, fontRegular, 10.5, maxWidth);
    wrapped.forEach((wl, idx) => {
      if (idx === 0 && wl.startsWith(labelSafe.trim())) {
        const rest = wl.slice(labelSafe.length);
        page.drawText(labelSafe, { x: marginX, y, size: 10.5, font: fontBold, color: rgb(0.08, 0.08, 0.08) });
        const labelW = fontBold.widthOfTextAtSize(labelSafe, 10.5);
        page.drawText(rest, { x: marginX + labelW, y, size: 10.5, font: fontRegular, color: rgb(0.08, 0.08, 0.08) });
      } else {
        page.drawText(wl, { x: marginX, y, size: 10.5, font: fontRegular, color: rgb(0.08, 0.08, 0.08) });
      }
      y -= 15;
    });
  }

  y -= 14;

  // Parágrafos principais
  const bodySize = 10.5;
  const lineHeight = 15.5;
  for (const p of doc.paragrafos) {
    const lines = wrapText(p, fontRegular, bodySize, maxWidth);
    lines.forEach((line, idx) => {
      drawJustifiedLine(page, line, marginX, y, maxWidth, fontRegular, bodySize, idx === lines.length - 1);
      y -= lineHeight;
    });
    y -= 9;
  }

  // Opções (checkboxes)
  if (doc.opcoes && doc.opcoes.length > 0) {
    for (const op of doc.opcoes) {
      const prefix = op.marcado ? '( X ) ' : '(   ) ';
      const lines = wrapText(`${prefix}${op.texto}`, fontRegular, bodySize, maxWidth - 10);
      lines.forEach((line, idx) => {
        if (idx === 0) {
          page.drawText(prefix, { x: marginX + 6, y, size: bodySize, font: fontBold, color: rgb(0.08, 0.08, 0.08) });
          const pw = fontBold.widthOfTextAtSize(prefix, bodySize);
          page.drawText(line.slice(prefix.length), {
            x: marginX + 6 + pw,
            y,
            size: bodySize,
            font: fontRegular,
            color: rgb(0.08, 0.08, 0.08),
          });
        } else {
          page.drawText(line, { x: marginX + 34, y, size: bodySize, font: fontRegular, color: rgb(0.08, 0.08, 0.08) });
        }
        y -= lineHeight;
      });
      y -= 5;
    }
    y -= 6;
  }

  // Parágrafos pós-opções
  if (doc.paragrafosPosOpcoes) {
    for (const p of doc.paragrafosPosOpcoes) {
      const lines = wrapText(p, fontRegular, bodySize, maxWidth);
      lines.forEach((line, idx) => {
        drawJustifiedLine(page, line, marginX, y, maxWidth, fontRegular, bodySize, idx === lines.length - 1);
        y -= lineHeight;
      });
      y -= 9;
    }
  }

  // Local e data
  y -= 16;
  page.drawText(sanitizeWinAnsi(doc.localData), {
    x: marginX,
    y,
    size: bodySize,
    font: fontRegular,
    color: rgb(0.08, 0.08, 0.08),
  });

  // Assinaturas principais
  y -= 56;
  const colW = maxWidth / 2;
  doc.assinaturas.forEach((a, idx) => {
    const centerX = marginX + colW * idx + colW / 2;
    const lineHalf = 95;
    page.drawLine({
      start: { x: centerX - lineHalf, y },
      end: { x: centerX + lineHalf, y },
      thickness: 0.8,
      color: rgb(0.15, 0.15, 0.15),
    });

    const tSafe = sanitizeWinAnsi(a.titulo);
    const tW = fontBold.widthOfTextAtSize(tSafe, 10);
    page.drawText(tSafe, {
      x: centerX - tW / 2,
      y: y - 14,
      size: 10,
      font: fontBold,
      color: rgb(0.08, 0.08, 0.08),
    });

    if (a.detalhe) {
      const detLines = wrapText(a.detalhe, fontRegular, 8.5, colW - 14);
      detLines.slice(0, 2).forEach((dl, lIdx) => {
        const dW = fontRegular.widthOfTextAtSize(dl, 8.5);
        page.drawText(dl, {
          x: centerX - dW / 2,
          y: y - 27 - lIdx * 11,
          size: 8.5,
          font: fontRegular,
          color: rgb(0.28, 0.32, 0.38),
        });
      });
    }
  });

  // Testemunhas
  if (doc.incluirTestemunhas) {
    y -= 82;
    for (let idx = 0; idx < 2; idx++) {
      const centerX = marginX + colW * idx + colW / 2;
      const lineHalf = 95;
      page.drawLine({
        start: { x: centerX - lineHalf, y },
        end: { x: centerX + lineHalf, y },
        thickness: 0.7,
        color: rgb(0.25, 0.25, 0.25),
      });
      const tituloT = `Testemunha ${idx + 1}`;
      const tw = fontBold.widthOfTextAtSize(tituloT, 9.5);
      page.drawText(tituloT, {
        x: centerX - tw / 2,
        y: y - 13,
        size: 9.5,
        font: fontBold,
        color: rgb(0.1, 0.1, 0.1),
      });
      const nLine = 'Nome: ____________________________';
      const cLine = 'CPF: _____________________________';
      page.drawText(nLine, {
        x: centerX - fontRegular.widthOfTextAtSize(nLine, 8.5) / 2,
        y: y - 27,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.25, 0.25, 0.25),
      });
      page.drawText(cLine, {
        x: centerX - fontRegular.widthOfTextAtSize(cLine, 8.5) / 2,
        y: y - 40,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.25, 0.25, 0.25),
      });
    }
  }

  // Rodapé
  if (doc.rodape) {
    const rSafe = sanitizeWinAnsi(doc.rodape);
    const rW = fontRegular.widthOfTextAtSize(rSafe, 10);
    page.drawText(rSafe, {
      x: (pageWidth - rW) / 2,
      y: 44,
      size: 10,
      font: fontRegular,
      color: rgb(0.2, 0.2, 0.2),
    });
  }

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes], { type: 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => window.URL.revokeObjectURL(url), 1000);
}

// ============================================================================
// AVISO DE ADVERTÊNCIA PREENCHÍVEL (WORD .DOCX + PDF .PDF FIÉIS AO MODELO)
// ============================================================================

export type HistoricoAdvertencia = '' | 'primeira' | 'reincidencia';

export interface DadosAdvertencia {
  empresaNome: string;
  empresaCnpj: string;
  empregadoNome: string;
  empregadoCpf: string;
  empregadoCargo: string;
  numeroAdvertencia: string;
  dataOcorrencia: string; // YYYY-MM-DD ou vazio
  horarioOcorrencia: string;
  localOcorrencia: string;
  descricaoOcorrencia: string;
  historico: HistoricoAdvertencia;
  datasAnteriores: string;
  cidadeUf: string;
  dataDocumento: string; // YYYY-MM-DD ou vazio
}

export function getAdvertenciaFileNameBase(dados: DadosAdvertencia): string {
  const slugNome = (dados.empregadoNome || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return slugNome ? `Aviso_de_Advertencia_${slugNome}` : 'Modelo_Aviso_de_Advertencia';
}

export async function gerarDocxAdvertencia(dados: DadosAdvertencia): Promise<Blob> {
  const emp = preencherOuLinha(dados.empresaNome, 35);
  const cnpj = preencherOuLinha(dados.empresaCnpj, 25);
  const func = preencherOuLinha(dados.empregadoNome, 35);
  const cpf = preencherOuLinha(dados.empregadoCpf, 22);
  const cargo = preencherOuLinha(dados.empregadoCargo, 24);
  const numAdv = preencherOuLinha(dados.numeroAdvertencia, 14);
  const dtOcor = formatarDataBR(dados.dataOcorrencia);
  const horario = preencherOuLinha(dados.horarioOcorrencia, 8);
  const local = preencherOuLinha(dados.localOcorrencia, 24);
  const descricao = (dados.descricaoOcorrencia || '').trim();
  const datasAnt = preencherOuLinha(dados.datasAnteriores, 32);
  const cidade = (dados.cidadeUf || '').trim() || 'Rio Verde/GO';
  const localData = `${cidade}, ${formatarDataExtenso(dados.dataDocumento)}.`;

  const parts: string[] = [];

  // Título
  parts.push(
    xmlParagraph(xmlRun('AVISO DE ADVERTÊNCIA AO EMPREGADO', { bold: true, sizeHalfPt: 28 }), {
      align: 'center',
      spaceAfter: 320,
    })
  );

  // Cabeçalho
  parts.push(
    xmlParagraph(
      xmlRun('Empresa: ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(`${emp}   `, { sizeHalfPt: 22 }) +
        xmlRun('CNPJ: ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(cnpj, { sizeHalfPt: 22 }),
      { align: 'left', spaceAfter: 100 }
    )
  );
  parts.push(
    xmlParagraph(
      xmlRun('Empregado(a): ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(`${func}   `, { sizeHalfPt: 22 }) +
        xmlRun('CPF: ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(cpf, { sizeHalfPt: 22 }),
      { align: 'left', spaceAfter: 100 }
    )
  );
  parts.push(
    xmlParagraph(
      xmlRun('Cargo/Função: ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(`${cargo}   `, { sizeHalfPt: 22 }) +
        xmlRun('Advertência nº: ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(numAdv, { sizeHalfPt: 22 }),
      { align: 'left', spaceAfter: 240 }
    )
  );

  // Introdução
  parts.push(
    xmlParagraph(
      xmlRun(
        'Pelo presente instrumento, fica Vossa Senhoria formalmente ADVERTIDO(A) em razão da(s) falta(s) discriminada(s) abaixo:',
        { sizeHalfPt: 22 }
      ),
      { align: 'both', spaceAfter: 200 }
    )
  );

  // 1. Descrição da ocorrência
  parts.push(
    xmlParagraph(xmlRun('1. Descrição da ocorrência', { bold: true, sizeHalfPt: 22 }), {
      align: 'left',
      spaceAfter: 100,
    })
  );
  parts.push(
    xmlParagraph(
      xmlRun(`Data da ocorrência: ${dtOcor}    Horário: ${horario}    Local: ${local}`, {
        sizeHalfPt: 22,
      }),
      { align: 'left', spaceAfter: 140 }
    )
  );

  if (descricao) {
    const linhasDesc = descricao.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (const l of linhasDesc) {
      parts.push(xmlParagraph(xmlRun(l, { sizeHalfPt: 22 }), { align: 'both', spaceAfter: 120 }));
    }
  } else {
    for (let i = 0; i < 5; i++) {
      parts.push(
        `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="0" w:color="999999"/></w:pBdr><w:spacing w:after="200"/></w:pPr><w:r><w:t xml:space="preserve"> </w:t></w:r></w:p>`
      );
    }
  }

  // 2. Histórico disciplinar
  parts.push(
    xmlParagraph(xmlRun('2. Histórico disciplinar (se houver)', { bold: true, sizeHalfPt: 22 }), {
      align: 'left',
      spaceBefore: 160,
      spaceAfter: 100,
    })
  );
  parts.push(
    xmlParagraph(
      xmlRun(dados.historico === 'primeira' ? '( X ) ' : '(   ) ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun('Primeira ocorrência', { sizeHalfPt: 22 }),
      { align: 'left', spaceAfter: 80 }
    )
  );
  parts.push(
    xmlParagraph(
      xmlRun(dados.historico === 'reincidencia' ? '( X ) ' : '(   ) ', { bold: true, sizeHalfPt: 22 }) +
        xmlRun(
          `Reincidência — Advertência(s) anterior(es) em: ${
            dados.datasAnteriores.trim() ? datasAnt : '___/___/____ - ___/___/____ - ___/___/____'
          }`,
          { sizeHalfPt: 22 }
        ),
      { align: 'left', spaceAfter: 220 }
    )
  );

  // Texto de encerramento CLT
  parts.push(
    xmlParagraph(
      xmlRun(
        'Esperamos que, doravante, Vossa Senhoria observe rigorosamente as normas internas e legais aplicáveis, evitando a reincidência da conduta ora registrada. A reiteração de faltas poderá acarretar a aplicação de penalidades mais severas, incluindo suspensão disciplinar e, em caso de nova reincidência, rescisão do contrato de trabalho por justa causa, nos termos do art. 482 da CLT.',
        { sizeHalfPt: 22 }
      ),
      { align: 'both', spaceAfter: 240 }
    )
  );

  // Local e data
  parts.push(
    xmlParagraph(xmlRun(localData, { sizeHalfPt: 22 }), {
      align: 'left',
      spaceAfter: 440,
    })
  );

  // Assinaturas Empregador / Empregado
  parts.push(
    xmlSignatureTable([
      {
        lines: [
          '____________________________________',
          'Empregador',
          ...(dados.empresaNome.trim() ? [dados.empresaNome.trim()] : []),
        ],
      },
      {
        lines: [
          '____________________________________',
          'Empregado(a)',
          ...(dados.empregadoNome.trim() ? [dados.empregadoNome.trim()] : []),
        ],
      },
    ])
  );

  parts.push(xmlParagraph('', { spaceAfter: 240 }));

  // Testemunhas
  parts.push(
    xmlSignatureTable([
      {
        lines: [
          '____________________________________',
          'Testemunha 1',
          'Nome: ______________________________',
          'CPF: _______________________________',
        ],
      },
      {
        lines: [
          '____________________________________',
          'Testemunha 2',
          'Nome: ______________________________',
          'CPF: _______________________________',
        ],
      },
    ])
  );

  // Rodapé Assinou / Recusou
  parts.push(
    xmlParagraph(xmlRun('(   ) Assinou   -   (   ) Recusou-se a assinar', { sizeHalfPt: 20, color: '334155' }), {
      align: 'center',
      spaceBefore: 280,
      spaceAfter: 0,
    })
  );

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${parts.join('\n')}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('word/document.xml', documentXml);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export async function gerarPdfAdvertencia(dados: DadosAdvertencia): Promise<Blob> {
  const emp = preencherOuLinha(dados.empresaNome, 32);
  const cnpj = preencherOuLinha(dados.empresaCnpj, 22);
  const func = preencherOuLinha(dados.empregadoNome, 32);
  const cpf = preencherOuLinha(dados.empregadoCpf, 20);
  const cargo = preencherOuLinha(dados.empregadoCargo, 24);
  const numAdv = preencherOuLinha(dados.numeroAdvertencia, 14);
  const dtOcor = formatarDataBR(dados.dataOcorrencia);
  const horario = preencherOuLinha(dados.horarioOcorrencia, 8);
  const local = preencherOuLinha(dados.localOcorrencia, 22);
  const descricao = (dados.descricaoOcorrencia || '').trim();
  const datasAnt = dados.datasAnteriores.trim()
    ? dados.datasAnteriores.trim()
    : '___/___/____ - ___/___/____ - ___/___/____';
  const cidade = (dados.cidadeUf || '').trim() || 'Rio Verde/GO';
  const localData = `${cidade}, ${formatarDataExtenso(dados.dataDocumento)}.`;

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const marginX = 56.7;
  const pageWidth = page.getWidth();
  const maxWidth = pageWidth - marginX * 2;
  let y = 784;

  const drawCentered = (text: string, font: PDFFont, size: number, yPos: number, color = rgb(0.05, 0.05, 0.05)) => {
    const safe = sanitizeWinAnsi(text);
    const w = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, { x: (pageWidth - w) / 2, y: yPos, size, font, color });
  };

  // Título
  drawCentered('AVISO DE ADVERTÊNCIA AO EMPREGADO', fontBold, 14, y);
  y -= 34;

  // Cabeçalho
  const headerLines = [
    `Empresa: ${emp}   CNPJ: ${cnpj}`,
    `Empregado(a): ${func}   CPF: ${cpf}`,
    `Cargo/Função: ${cargo}   Advertência nº: ${numAdv}`,
  ];
  for (const hl of headerLines) {
    const wrapped = wrapText(hl, fontBold, 10.5, maxWidth);
    for (const line of wrapped) {
      page.drawText(line, { x: marginX, y, size: 10.5, font: fontBold, color: rgb(0.08, 0.08, 0.08) });
      y -= 16;
    }
    y -= 4;
  }

  y -= 10;

  // Parágrafo introdutório
  const introLines = wrapText(
    'Pelo presente instrumento, fica Vossa Senhoria formalmente ADVERTIDO(A) em razão da(s) falta(s) discriminada(s) abaixo:',
    fontRegular,
    10.5,
    maxWidth
  );
  introLines.forEach((line, idx) => {
    drawJustifiedLine(page, line, marginX, y, maxWidth, fontRegular, 10.5, idx === introLines.length - 1);
    y -= 15.5;
  });
  y -= 10;

  // Seção 1
  page.drawText(sanitizeWinAnsi('1. Descrição da ocorrência'), {
    x: marginX,
    y,
    size: 10.5,
    font: fontBold,
    color: rgb(0.08, 0.08, 0.08),
  });
  y -= 18;

  const metaLines = wrapText(
    `Data da ocorrência: ${dtOcor}    Horário: ${horario}    Local: ${local}`,
    fontRegular,
    10.5,
    maxWidth
  );
  for (const ml of metaLines) {
    page.drawText(ml, { x: marginX, y, size: 10.5, font: fontRegular, color: rgb(0.08, 0.08, 0.08) });
    y -= 16;
  }
  y -= 6;

  if (descricao) {
    const paragrafosDesc = descricao.split(/\r?\n/);
    let totalDrawn = 0;
    for (const par of paragrafosDesc) {
      if (!par.trim()) {
        y -= 8;
        continue;
      }
      const wrapped = wrapText(par, fontRegular, 10.5, maxWidth);
      wrapped.forEach((line, idx) => {
        if (totalDrawn < 10) {
          drawJustifiedLine(page, line, marginX, y, maxWidth, fontRegular, 10.5, idx === wrapped.length - 1);
          y -= 15.5;
          totalDrawn++;
        }
      });
      y -= 4;
    }
    // Espaço mínimo visual se texto curto
    if (totalDrawn < 3) {
      y -= (3 - totalDrawn) * 14;
    }
  } else {
    for (let i = 0; i < 5; i++) {
      y -= 18;
      page.drawLine({
        start: { x: marginX, y },
        end: { x: pageWidth - marginX, y },
        thickness: 0.7,
        color: rgb(0.6, 0.6, 0.6),
      });
      y -= 4;
    }
  }

  y -= 14;

  // Seção 2
  page.drawText(sanitizeWinAnsi('2. Histórico disciplinar (se houver)'), {
    x: marginX,
    y,
    size: 10.5,
    font: fontBold,
    color: rgb(0.08, 0.08, 0.08),
  });
  y -= 18;

  const primPrefix = dados.historico === 'primeira' ? '( X ) ' : '(   ) ';
  page.drawText(sanitizeWinAnsi(`${primPrefix}Primeira ocorrência`), {
    x: marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.08, 0.08, 0.08),
  });
  y -= 17;

  const reincPrefix = dados.historico === 'reincidencia' ? '( X ) ' : '(   ) ';
  const reincLines = wrapText(
    `${reincPrefix}Reincidência - Advertência(s) anterior(es) em: ${datasAnt}`,
    fontRegular,
    10.5,
    maxWidth
  );
  for (const rl of reincLines) {
    page.drawText(rl, { x: marginX, y, size: 10.5, font: fontRegular, color: rgb(0.08, 0.08, 0.08) });
    y -= 16;
  }
  y -= 12;

  // Encerramento CLT
  const clausulaLines = wrapText(
    'Esperamos que, doravante, Vossa Senhoria observe rigorosamente as normas internas e legais aplicáveis, evitando a reincidência da conduta ora registrada. A reiteração de faltas poderá acarretar a aplicação de penalidades mais severas, incluindo suspensão disciplinar e, em caso de nova reincidência, rescisão do contrato de trabalho por justa causa, nos termos do art. 482 da CLT.',
    fontRegular,
    10.5,
    maxWidth
  );
  clausulaLines.forEach((line, idx) => {
    drawJustifiedLine(page, line, marginX, y, maxWidth, fontRegular, 10.5, idx === clausulaLines.length - 1);
    y -= 15.5;
  });

  y -= 18;

  // Local e data
  page.drawText(sanitizeWinAnsi(localData), {
    x: marginX,
    y,
    size: 10.5,
    font: fontRegular,
    color: rgb(0.08, 0.08, 0.08),
  });

  // Assinaturas 2 colunas
  const colW = maxWidth / 2;
  y = Math.min(y - 54, 245);

  const drawColSig = (colIdx: number, yPos: number, titulo: string, subLines: string[]) => {
    const cx = marginX + colW * colIdx + colW / 2;
    page.drawLine({
      start: { x: cx - 95, y: yPos },
      end: { x: cx + 95, y: yPos },
      thickness: 0.8,
      color: rgb(0.12, 0.12, 0.12),
    });
    const tSafe = sanitizeWinAnsi(titulo);
    page.drawText(tSafe, {
      x: cx - fontBold.widthOfTextAtSize(tSafe, 10) / 2,
      y: yPos - 14,
      size: 10,
      font: fontBold,
      color: rgb(0.08, 0.08, 0.08),
    });
    subLines.forEach((sl, idx) => {
      const sSafe = sanitizeWinAnsi(sl);
      page.drawText(sSafe, {
        x: cx - fontRegular.widthOfTextAtSize(sSafe, 8.5) / 2,
        y: yPos - 27 - idx * 12,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.25, 0.25, 0.25),
      });
    });
  };

  drawColSig(0, y, 'Empregador', dados.empresaNome.trim() ? [dados.empresaNome.trim().slice(0, 40)] : []);
  drawColSig(1, y, 'Empregado(a)', dados.empregadoNome.trim() ? [dados.empregadoNome.trim().slice(0, 40)] : []);

  y -= 78;
  drawColSig(0, y, 'Testemunha 1', ['Nome: ____________________________', 'CPF: _____________________________']);
  drawColSig(1, y, 'Testemunha 2', ['Nome: ____________________________', 'CPF: _____________________________']);

  // Rodapé
  drawCentered('(   ) Assinou   -   (   ) Recusou-se a assinar', fontRegular, 10, 42, rgb(0.2, 0.2, 0.2));

  const pdfBytes = await pdfDoc.save();
  return new Blob([pdfBytes], { type: 'application/pdf' });
}

