import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ParsedFichaEmployee {
  nome: string;
  cpf: string;
  ctpsDigital: string;
  ctpsNumero: string;
  ctpsSerie: string;
  ctpsUf: string;
  rg: string;
  rgOrgaoEmissor: string;
  nacionalidade: string;
  estadoCivil: string;
  sexo: string;
  cargo: string;
  funcao: string;
  cbo: string;
  endereco: string;
  dataNascimento: string;
  dataAdmissao: string;
  salario: string;
  horarioTrabalho: string;
  horarioIntervalo: string;
  pis: string;
  matriculaESocial: string;
  numeroRegistro: string;
  sourceFile: string;
  sourcePage: number;
}

export interface ParsedCompanyBatch {
  key: string; // CNPJ digits or normalized name
  razaoSocial: string;
  cnpj: string;
  endereco: string;
  cidadeUf: string;
  cidade: string;
  uf: string;
  employees: ParsedFichaEmployee[];
}

export interface BatchParseResult {
  companies: ParsedCompanyBatch[];
  totalPagesScanned: number;
  totalEmployeesExtracted: number;
  skippedPages: number;
  duplicatesIgnored: number;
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

export function formatDataExtensoPtBr(date: Date = new Date()): string {
  const dia = String(date.getDate()).padStart(2, '0');
  const mes = MESES_PT[date.getMonth()];
  const ano = date.getFullYear();
  return `${dia} de ${mes} de ${ano}`;
}

export function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanAddress(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/,\s*-\s*CEP:/gi, ' - CEP:')
    .replace(/,\s*,/g, ',')
    .replace(/\s+,/g, ',')
    .replace(/[,\s-]+$/g, '')
    .trim();
}

function toTitleCaseCity(city: string): string {
  const lowerWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);
  return city
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word, idx) =>
      idx > 0 && lowerWords.has(word)
        ? word
        : word.charAt(0).toUpperCase() + word.slice(1)
    )
    .join(' ');
}

export function extractCidadeUf(address: string): { cidadeUf: string; cidade: string; uf: string } {
  const cleaned = address
    .replace(/-?\s*CEP:\s*[\d.-]+/gi, '')
    .replace(/[,\s-]+$/g, '')
    .trim();

  // Pattern: "... , RIO VERDE, GO" or "... , RIO VERDE - GO" or "... , RIO VERDE/GO"
  const match = cleaned.match(/(?:^|,\s*)([^,/-]{2,50}?)\s*(?:,|\s-\s|\/)\s*([A-Z]{2})$/i);
  if (match) {
    const cidade = toTitleCaseCity(match[1]);
    const uf = match[2].toUpperCase();
    return { cidadeUf: `${cidade}/${uf}`, cidade, uf };
  }

  return { cidadeUf: '', cidade: '', uf: '' };
}

export function formatNacionalidade(paisRaw: string, sexoRaw: string): string {
  const paisNorm = normalizeText(paisRaw);
  const isFem = normalizeText(sexoRaw).startsWith('fem');
  const isMasc = normalizeText(sexoRaw).startsWith('masc');

  if (!paisNorm || paisNorm.includes('brasil')) {
    if (isFem) return 'brasileira';
    if (isMasc) return 'brasileiro';
    return 'brasileiro(a)';
  }

  const map: Record<string, [string, string]> = {
    venezuela: ['venezuelano', 'venezuelana'],
    argentina: ['argentino', 'argentina'],
    paraguai: ['paraguaio', 'paraguaia'],
    bolivia: ['boliviano', 'boliviana'],
    colombia: ['colombiano', 'colombiana'],
    peru: ['peruano', 'peruana'],
    haiti: ['haitiano', 'haitiana'],
    portugal: ['português', 'portuguesa'],
    cuba: ['cubano', 'cubana'],
    angola: ['angolano', 'angolana'],
    uruguai: ['uruguaio', 'uruguaia'],
    chile: ['chileno', 'chilena'],
    equador: ['equatoriano', 'equatoriana'],
    mexico: ['mexicano', 'mexicana'],
    espanha: ['espanhol', 'espanhola'],
    italia: ['italiano', 'italiana'],
    japao: ['japonês', 'japonesa'],
    china: ['chinês', 'chinesa'],
    'arabia saudita': ['saudita', 'saudita'],
    'estados unidos': ['norte-americano', 'norte-americana'],
    franca: ['francês', 'francesa'],
    alemanha: ['alemão', 'alemã'],
    senegal: ['senegalês', 'senegalesa'],
    mocambique: ['moçambicano', 'moçambicana'],
    nigeria: ['nigeriano', 'nigeriana'],
  };

  for (const [key, [m, f]] of Object.entries(map)) {
    if (paisNorm.includes(key)) {
      if (isFem) return f;
      if (isMasc) return m;
      return `${m}(a)`;
    }
  }

  return paisRaw.trim().toLowerCase();
}

export function formatEstadoCivil(estadoRaw: string, sexoRaw: string): string {
  const clean = estadoRaw.trim();
  if (!clean) return '';
  const norm = normalizeText(clean);
  const isFem = normalizeText(sexoRaw).startsWith('fem');
  const isMasc = normalizeText(sexoRaw).startsWith('masc');

  if (norm.startsWith('casad')) return isFem ? 'casada' : isMasc ? 'casado' : 'casado(a)';
  if (norm.startsWith('solteir')) return isFem ? 'solteira' : isMasc ? 'solteiro' : 'solteiro(a)';
  if (norm.startsWith('divorciad')) return isFem ? 'divorciada' : isMasc ? 'divorciado' : 'divorciado(a)';
  if (norm.startsWith('viuv')) return isFem ? 'viúva' : isMasc ? 'viúvo' : 'viúvo(a)';
  if (norm.startsWith('separad')) return isFem ? 'separada' : isMasc ? 'separado' : 'separado(a)';
  if (norm.startsWith('desquitad')) return isFem ? 'desquitada' : isMasc ? 'desquitado' : 'desquitado(a)';
  if (norm.includes('uniao') && norm.includes('estavel')) return 'em união estável';

  return clean.toLowerCase();
}

export function formatCargo(cargoRaw: string, funcaoRaw: string): string {
  const value = (cargoRaw || funcaoRaw || '').trim();
  if (!value) return '';
  const acronyms = new Set(['TI', 'RH', 'DP', 'PCP', 'ADM', 'PCD', 'CNC', 'SST', 'CIPA', 'I', 'II', 'III', 'IV', 'V']);
  return value
    .split(/\s+/)
    .map((token) => {
      const upper = token.toUpperCase();
      if (acronyms.has(upper)) return upper;
      return token.toLowerCase();
    })
    .join(' ');
}

function findLabel(items: PdfTextItem[], expected: string, minY = 0, maxY = 1000): PdfTextItem | undefined {
  const target = normalizeText(expected);
  return items.find(
    (it) => it.y >= minY && it.y <= maxY && normalizeText(it.str) === target
  );
}

/**
 * Extracts all non-label text items positioned inside a rectangular bounding box,
 * sorted top-to-bottom (descending Y) and left-to-right (ascending X).
 */
function extractBoxText(
  items: PdfTextItem[],
  labelItems: Set<PdfTextItem>,
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
): string {
  const matched = items.filter(
    (it) =>
      !labelItems.has(it) &&
      it.x >= bounds.minX &&
      it.x <= bounds.maxX &&
      it.y >= bounds.minY &&
      it.y <= bounds.maxY
  );

  if (matched.length === 0) return '';

  // Sort by row (descending Y with 3pt tolerance) then ascending X
  matched.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 3) return b.y - a.y;
    return a.x - b.x;
  });

  return matched
    .map((m) => m.str.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic coordinate/label-anchored parser for a single page of a
 * standard "REGISTRO DE EMPREGADO" PDF. Returns null if the page is a
 * continuation page (e.g., contrato de experiência) or not a ficha.
 */
export function parseFichaRegistroPage(
  items: PdfTextItem[],
  sourceFile: string,
  sourcePage: number
): { company: Omit<ParsedCompanyBatch, 'employees'>; employee: ParsedFichaEmployee } | null {
  if (!items || items.length === 0) return null;

  const hasTitle = items.some((it) => normalizeText(it.str).includes('registro de empregado'));
  const lblEmpregador = findLabel(items, 'Empregador');
  const lblEmpregado = findLabel(items, 'Empregado');
  const lblAdmissao = findLabel(items, 'Data de Admissão');

  // Continuation pages (like "INFORMAÇÕES DO CONTRATO DE PRAZO DETERMINADO") do NOT have Empregador/Empregado/Data de Admissão labels
  if (!hasTitle || !lblEmpregador || !lblEmpregado || !lblAdmissao) {
    return null;
  }

  // Locate all key structural labels on this page
  const lblMatricula = findLabel(items, 'Matrícula eSocial');
  const lblNumero = findLabel(items, 'Nº', 780, 840);
  const lblCnpj =
    findLabel(items, 'CNPJ', lblEmpregador.y - 15, lblEmpregador.y + 15) ||
    findLabel(items, 'CPF', lblEmpregador.y - 15, lblEmpregador.y + 15);
  const lblEnderecoEmp = findLabel(items, 'Endereço', 740, 785);
  const lblBeneficiarios = findLabel(items, 'Beneficiários');
  const lblResidencia = findLabel(items, 'Residência');
  const lblDataNasc = findLabel(items, 'Data de nascimento');
  const lblLocalNasc = findLabel(items, 'Local do nascimento');
  const lblNacionalidade = findLabel(items, 'País da nacionalidade');
  const lblEstadoCivil = findLabel(items, 'Estado civil');
  const lblPai = findLabel(items, 'Pai', 640, 680);
  const lblRg = findLabel(items, 'Cédula de Identidade');
  const lblDataEmissaoRg = findLabel(items, 'Data de emissão');
  const lblOrgaoEmissor = findLabel(items, 'Órgão/UF emissor');
  const lblTitulo = findLabel(items, 'Título Eleitoral');
  const lblCtps = findLabel(items, 'CTPS');
  const lblSerie = findLabel(items, 'Série');
  const lblDataExpCtps = findLabel(items, 'Data de expedição da CTPS');
  const lblUfCtps = findLabel(items, 'UF CTPS');
  const ctpsRowY = lblCtps ? lblCtps.y : 619;
  const lblCpf = findLabel(items, 'CPF', ctpsRowY - 15, ctpsRowY + 15);
  const lblCnh = findLabel(items, 'Cart. Nac. Habilitação');
  const lblDocMilitar = findLabel(items, 'Doc. militar');
  const lblSexo = findLabel(items, 'Sexo');
  const lblGrau = findLabel(items, 'Grau de instrução');
  const lblDeficiencia = findLabel(items, 'Deficiência');
  const lblCargo = findLabel(items, 'Cargo');
  const lblFuncao = findLabel(items, 'Função');
  const lblCbo = findLabel(items, 'C.B.O.');
  const lblSalario = findLabel(items, 'Salário', 530, 565);
  const lblPor = findLabel(items, 'Por', 530, 565);
  const lblHorarioTrab = findLabel(items, 'Horário de Trabalho');
  const lblHorarioInt = findLabel(items, 'Horário de Intervalo');
  const lblFgts = findLabel(items, 'Opção em');
  const lblPisSobNo = findLabel(items, 'Sob nº');
  const lblPisDomicilio = findLabel(items, 'Domicílio bancário');
  const lblAgencia = findLabel(items, 'Agência código');

  // Mark all known static labels so they are never captured as field values
  const labelSet = new Set<PdfTextItem>(
    [
      lblMatricula,
      lblNumero,
      lblEmpregador,
      lblCnpj,
      lblEnderecoEmp,
      lblEmpregado,
      lblBeneficiarios,
      lblResidencia,
      lblDataNasc,
      lblLocalNasc,
      lblNacionalidade,
      lblEstadoCivil,
      lblPai,
      lblRg,
      lblDataEmissaoRg,
      lblOrgaoEmissor,
      lblTitulo,
      lblCtps,
      lblSerie,
      lblDataExpCtps,
      lblUfCtps,
      lblCpf,
      lblCnh,
      lblDocMilitar,
      lblSexo,
      lblGrau,
      lblDeficiencia,
      lblCargo,
      lblFuncao,
      lblCbo,
      lblAdmissao,
      lblSalario,
      lblPor,
      lblHorarioTrab,
      lblHorarioInt,
      lblFgts,
      lblPisSobNo,
      lblPisDomicilio,
      lblAgencia,
    ].filter((x): x is PdfTextItem => Boolean(x))
  );

  // --- COMPANY FIELDS ---
  const cnpjX = lblCnpj ? lblCnpj.x : 466;
  const endEmpY = lblEnderecoEmp ? lblEnderecoEmp.y : lblEmpregador.y - 24;

  const razaoSocial = extractBoxText(items, labelSet, {
    minX: lblEmpregador.x - 4,
    maxX: cnpjX - 5,
    minY: endEmpY + 2,
    maxY: lblEmpregador.y - 1,
  });

  const cnpj = extractBoxText(items, labelSet, {
    minX: cnpjX - 6,
    maxX: 620,
    minY: endEmpY + 2,
    maxY: (lblCnpj ? lblCnpj.y : lblEmpregador.y) - 1,
  });

  const enderecoEmpresaRaw = extractBoxText(items, labelSet, {
    minX: (lblEnderecoEmp ? lblEnderecoEmp.x : lblEmpregador.x) - 4,
    maxX: 620,
    minY: lblEmpregado.y + 2,
    maxY: endEmpY - 1,
  });
  const enderecoEmpresa = cleanAddress(enderecoEmpresaRaw);
  const { cidadeUf, cidade, uf } = extractCidadeUf(enderecoEmpresaRaw);

  // --- EMPLOYEE FIELDS ---
  const benefX = lblBeneficiarios ? lblBeneficiarios.x : 289;
  const resY = lblResidencia ? lblResidencia.y : lblEmpregado.y - 20;
  const dataNascY = lblDataNasc ? lblDataNasc.y : resY - 35;

  const nome = extractBoxText(items, labelSet, {
    minX: lblEmpregado.x - 4,
    maxX: benefX - 5,
    minY: resY + 2,
    maxY: lblEmpregado.y - 1,
  });

  const enderecoColabRaw = extractBoxText(items, labelSet, {
    minX: (lblResidencia ? lblResidencia.x : lblEmpregado.x) - 4,
    maxX: benefX - 5,
    minY: dataNascY + 2,
    maxY: resY - 1,
  });
  const enderecoColab = cleanAddress(enderecoColabRaw);

  const matriculaESocial = lblMatricula
    ? extractBoxText(items, labelSet, {
        minX: lblMatricula.x - 4,
        maxX: (lblNumero ? lblNumero.x : 510) - 5,
        minY: lblEmpregador.y + 2,
        maxY: lblMatricula.y - 1,
      })
    : '';

  const numeroRegistro = lblNumero
    ? extractBoxText(items, labelSet, {
        minX: lblNumero.x - 4,
        maxX: 620,
        minY: lblEmpregador.y + 2,
        maxY: lblNumero.y - 1,
      })
    : '';

  // Birth, Nationality, Marital Status
  const paiY = lblPai ? lblPai.y : dataNascY - 16;
  const dataNascimento = lblDataNasc
    ? extractBoxText(items, labelSet, {
        minX: lblDataNasc.x - 4,
        maxX: (lblLocalNasc ? lblLocalNasc.x : 193) - 4,
        minY: paiY + 2,
        maxY: lblDataNasc.y - 1,
      })
    : '';

  const paisNacionalidadeRaw = lblNacionalidade
    ? extractBoxText(items, labelSet, {
        minX: lblNacionalidade.x - 4,
        maxX: (lblEstadoCivil ? lblEstadoCivil.x : 494) - 4,
        minY: paiY + 2,
        maxY: lblNacionalidade.y - 1,
      })
    : '';

  const estadoCivilRaw = lblEstadoCivil
    ? extractBoxText(items, labelSet, {
        minX: lblEstadoCivil.x - 4,
        maxX: 620,
        minY: paiY + 2,
        maxY: lblEstadoCivil.y - 1,
      })
    : '';

  // RG & Orgao Emissor
  const ctpsY = lblCtps ? lblCtps.y : (lblRg ? lblRg.y - 16 : 619);
  const rg = lblRg
    ? extractBoxText(items, labelSet, {
        minX: lblRg.x - 4,
        maxX: (lblDataEmissaoRg ? lblDataEmissaoRg.x : 193) - 4,
        minY: ctpsY + 2,
        maxY: lblRg.y - 1,
      })
    : '';

  const rgOrgaoEmissor = lblOrgaoEmissor
    ? extractBoxText(items, labelSet, {
        minX: lblOrgaoEmissor.x - 4,
        maxX: (lblTitulo ? lblTitulo.x : 325) - 4,
        minY: ctpsY + 2,
        maxY: lblOrgaoEmissor.y - 1,
      })
    : '';

  // CTPS, Serie, UF, CPF
  const docMilitarY = lblDocMilitar ? lblDocMilitar.y : ctpsY - 16;
  const ctpsNumero = lblCtps
    ? extractBoxText(items, labelSet, {
        minX: lblCtps.x - 4,
        maxX: (lblSerie ? lblSerie.x : 149) - 4,
        minY: docMilitarY + 2,
        maxY: lblCtps.y - 1,
      })
    : '';

  const ctpsSerie = lblSerie
    ? extractBoxText(items, labelSet, {
        minX: lblSerie.x - 4,
        maxX: (lblDataExpCtps ? lblDataExpCtps.x : 201) - 4,
        minY: docMilitarY + 2,
        maxY: lblSerie.y - 1,
      })
    : '';

  const ctpsUf = lblUfCtps
    ? extractBoxText(items, labelSet, {
        minX: lblUfCtps.x - 4,
        maxX: (lblCpf ? lblCpf.x : 325) - 4,
        minY: docMilitarY + 2,
        maxY: lblUfCtps.y - 1,
      })
    : '';

  const cpf = lblCpf
    ? extractBoxText(items, labelSet, {
        minX: lblCpf.x - 4,
        maxX: (lblCnh ? lblCnh.x : 419) - 4,
        minY: docMilitarY + 2,
        maxY: lblCpf.y - 1,
      })
    : '';

  // Sexo
  const defY = lblDeficiencia ? lblDeficiencia.y : (lblSexo ? lblSexo.y - 16 : 586);
  const sexo = lblSexo
    ? extractBoxText(items, labelSet, {
        minX: lblSexo.x - 4,
        maxX: (lblGrau ? lblGrau.x : 405) - 4,
        minY: defY + 2,
        maxY: lblSexo.y - 1,
      })
    : '';

  // Cargo, Função, CBO
  const cargo = lblCargo
    ? extractBoxText(items, labelSet, {
        minX: lblCargo.x - 4,
        maxX: (lblFuncao ? lblFuncao.x : 314) - 4,
        minY: lblAdmissao.y + 2,
        maxY: lblCargo.y - 1,
      })
    : '';

  const funcao = lblFuncao
    ? extractBoxText(items, labelSet, {
        minX: lblFuncao.x - 4,
        maxX: (lblCbo ? lblCbo.x : 515) - 4,
        minY: lblAdmissao.y + 2,
        maxY: lblFuncao.y - 1,
      })
    : '';

  const cbo = lblCbo
    ? extractBoxText(items, labelSet, {
        minX: lblCbo.x - 4,
        maxX: 620,
        minY: lblAdmissao.y + 2,
        maxY: lblCbo.y - 1,
      })
    : '';

  // Admissão, Salário, Horário de Trabalho, Horário de Intervalo
  const fgtsY = lblFgts ? lblFgts.y : lblAdmissao.y - 19;
  const dataAdmissao = extractBoxText(items, labelSet, {
    minX: lblAdmissao.x - 4,
    maxX: (lblSalario ? lblSalario.x : 98) - 4,
    minY: fgtsY + 2,
    maxY: lblAdmissao.y - 1,
  });

  const salario = lblSalario
    ? extractBoxText(items, labelSet, {
        minX: lblSalario.x - 4,
        maxX: (lblPor ? lblPor.x : 201) - 4,
        minY: fgtsY + 2,
        maxY: lblSalario.y - 1,
      })
    : '';

  const horarioTrabalho = lblHorarioTrab
    ? extractBoxText(items, labelSet, {
        minX: lblHorarioTrab.x - 4,
        maxX: (lblHorarioInt ? lblHorarioInt.x : 428) - 4,
        minY: fgtsY + 2,
        maxY: lblHorarioTrab.y - 1,
      })
    : '';

  const horarioIntervalo = lblHorarioInt
    ? extractBoxText(items, labelSet, {
        minX: lblHorarioInt.x - 4,
        maxX: 620,
        minY: fgtsY + 2,
        maxY: lblHorarioInt.y - 1,
      })
    : '';

  // PIS
  const pis = lblPisSobNo
    ? extractBoxText(items, labelSet, {
        minX: lblPisSobNo.x - 4,
        maxX: (lblPisDomicilio ? lblPisDomicilio.x : 182) - 4,
        minY: (lblAgencia ? lblAgencia.y : lblPisSobNo.y - 16) + 2,
        maxY: lblPisSobNo.y - 1,
      })
    : '';

  if (!nome && !cpf) {
    return null;
  }

  const cnpjDigits = cnpj.replace(/\D/g, '');
  const companyKey = cnpjDigits || normalizeText(razaoSocial || 'empresa-nao-identificada');

  // CTPS Digital uses the employee's CPF number as unique identifier (Portaria SEPRT 1.065/2019)
  const ctpsDigital = cpf || ctpsNumero;

  return {
    company: {
      key: companyKey,
      razaoSocial: razaoSocial || 'EMPRESA NÃO IDENTIFICADA',
      cnpj,
      endereco: enderecoEmpresa,
      cidadeUf,
      cidade,
      uf,
    },
    employee: {
      nome,
      cpf,
      ctpsDigital,
      ctpsNumero,
      ctpsSerie,
      ctpsUf,
      rg,
      rgOrgaoEmissor,
      nacionalidade: formatNacionalidade(paisNacionalidadeRaw, sexo),
      estadoCivil: formatEstadoCivil(estadoCivilRaw, sexo),
      sexo,
      cargo: formatCargo(cargo, funcao),
      funcao,
      cbo,
      endereco: enderecoColab,
      dataNascimento,
      dataAdmissao,
      salario,
      horarioTrabalho,
      horarioIntervalo,
      pis,
      matriculaESocial,
      numeroRegistro,
      sourceFile,
      sourcePage,
    },
  };
}

/**
 * Parses one or more PDF files (multi-page single PDF or multiple PDFs)
 * deterministically without AI, grouping employees by company (CNPJ/Razão Social).
 */
export async function parseFichasRegistroBatch(
  files: File[],
  onProgress?: (info: { currentFile: string; page: number; totalPagesInFile: number; employeesFound: number }) => void
): Promise<BatchParseResult> {
  const companiesMap = new Map<string, ParsedCompanyBatch>();
  const seenEmployeeKeys = new Set<string>();

  let totalPagesScanned = 0;
  let totalEmployeesExtracted = 0;
  let skippedPages = 0;
  let duplicatesIgnored = 0;

  for (const file of files) {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(arrayBuffer),
      useSystemFonts: true,
    });
    const pdfDoc = await loadingTask.promise;

    try {
      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        totalPagesScanned++;
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();

        const items: PdfTextItem[] = [];
        for (const rawItem of textContent.items) {
          if ('str' in rawItem && rawItem.str && rawItem.str.trim()) {
            items.push({
              str: rawItem.str,
              x: rawItem.transform[4],
              y: rawItem.transform[5],
              width: rawItem.width || 0,
              height: rawItem.height || 0,
            });
          }
        }

        const parsed = parseFichaRegistroPage(items, file.name, pageNum);
        if (!parsed) {
          skippedPages++;
        } else {
          const cpfDigits = parsed.employee.cpf.replace(/\D/g, '');
          const empUniqueKey = `${parsed.company.key}::${cpfDigits || normalizeText(parsed.employee.nome)}`;

          if (seenEmployeeKeys.has(empUniqueKey)) {
            duplicatesIgnored++;
          } else {
            seenEmployeeKeys.add(empUniqueKey);
            let batch = companiesMap.get(parsed.company.key);
            if (!batch) {
              batch = {
                ...parsed.company,
                employees: [],
              };
              companiesMap.set(parsed.company.key, batch);
            } else {
              // Fill any missing company metadata from subsequent pages
              if (!batch.endereco && parsed.company.endereco) batch.endereco = parsed.company.endereco;
              if (!batch.cidadeUf && parsed.company.cidadeUf) {
                batch.cidadeUf = parsed.company.cidadeUf;
                batch.cidade = parsed.company.cidade;
                batch.uf = parsed.company.uf;
              }
            }
            batch.employees.push(parsed.employee);
            totalEmployeesExtracted++;
          }
        }

        if (onProgress && (pageNum % 2 === 0 || pageNum === pdfDoc.numPages)) {
          onProgress({
            currentFile: file.name,
            page: pageNum,
            totalPagesInFile: pdfDoc.numPages,
            employeesFound: totalEmployeesExtracted,
          });
        }
      }
    } finally {
      if (typeof (pdfDoc as { cleanup?: () => Promise<void> }).cleanup === 'function') {
        await (pdfDoc as { cleanup: () => Promise<void> }).cleanup().catch(() => {});
      }
      if (typeof (pdfDoc as { destroy?: () => Promise<void> }).destroy === 'function') {
        await (pdfDoc as { destroy: () => Promise<void> }).destroy().catch(() => {});
      }
      if (typeof (loadingTask as { destroy?: () => Promise<void> }).destroy === 'function') {
        await (loadingTask as { destroy: () => Promise<void> }).destroy().catch(() => {});
      }
    }
  }

  const companies = Array.from(companiesMap.values())
    .map((batch) => {
      if (!batch.cidadeUf && batch.employees.length > 0) {
        const counts = new Map<string, { count: number; cidade: string; uf: string; cidadeUf: string }>();
        for (const emp of batch.employees) {
          const parsedCity = extractCidadeUf(emp.endereco);
          if (parsedCity.cidadeUf) {
            const existing = counts.get(parsedCity.cidadeUf);
            if (existing) {
              existing.count++;
            } else {
              counts.set(parsedCity.cidadeUf, { count: 1, ...parsedCity });
            }
          }
        }
        let best: { count: number; cidade: string; uf: string; cidadeUf: string } | undefined;
        for (const entry of counts.values()) {
          if (!best || entry.count > best.count) best = entry;
        }
        if (best) {
          return {
            ...batch,
            cidadeUf: best.cidadeUf,
            cidade: best.cidade,
            uf: best.uf,
          };
        }
      }
      return batch;
    })
    .sort((a, b) => a.razaoSocial.localeCompare(b.razaoSocial, 'pt-BR'));

  return {
    companies,
    totalPagesScanned,
    totalEmployeesExtracted,
    skippedPages,
    duplicatesIgnored,
  };
}

/**
 * Maps a ParsedCompanyBatch into Auto Termos globalFormData and collaboratorsData
 * dynamically matching any variable names used by the selected templates.
 */
export function mapCompanyBatchToTemplateData(
  company: ParsedCompanyBatch,
  globalVariables: string[],
  collaboratorVariables: string[],
  existingGlobalData: Record<string, string> = {}
): {
  globalData: Record<string, string>;
  collaborators: Record<string, string>[];
} {
  const defaultDate = formatDataExtensoPtBr();
  const globalData: Record<string, string> = { ...existingGlobalData };

  for (const v of globalVariables) {
    const u = v.toUpperCase();
    if (
      u.includes('NOME DA EMPRESA') ||
      u.includes('RAZÃO SOCIAL') ||
      u.includes('RAZAO SOCIAL') ||
      u === 'EMPREGADOR' ||
      u.includes('NOME DO EMPREGADOR')
    ) {
      globalData[v] = company.razaoSocial;
    } else if (u.includes('CNPJ')) {
      globalData[v] = company.cnpj;
    } else if (u.includes('ENDEREÇO') || u.includes('ENDERECO')) {
      globalData[v] = company.endereco;
    } else if (u === 'CIDADE/UF' || u.includes('CIDADE/UF') || u.includes('MUNICÍPIO/UF')) {
      globalData[v] = company.cidadeUf || existingGlobalData[v] || 'Rio Verde/GO';
    } else if (u === 'CIDADE') {
      globalData[v] = company.cidade || existingGlobalData[v] || 'Rio Verde';
    } else if (u === 'UF') {
      globalData[v] = company.uf || existingGlobalData[v] || 'GO';
    } else if (u === 'DATA' || u.includes('DATA DE ASSINATURA')) {
      globalData[v] = existingGlobalData[v]?.trim() ? existingGlobalData[v] : defaultDate;
    }
  }

  const collaborators: Record<string, string>[] = company.employees.map((emp) => {
    const row: Record<string, string> = {};
    for (const v of collaboratorVariables) {
      const u = v.toUpperCase();
      if (u.includes('NOME') || u === 'EMPREGADO' || u === 'COLABORADOR' || u === 'FUNCIONÁRIO') {
        row[v] = emp.nome;
      } else if (u.includes('CTPS DIGITAL')) {
        row[v] = emp.ctpsDigital;
      } else if (u.includes('CTPS')) {
        row[v] = emp.ctpsNumero
          ? `${emp.ctpsNumero}${emp.ctpsSerie ? ` / Série ${emp.ctpsSerie}` : ''}${emp.ctpsUf ? `-${emp.ctpsUf}` : ''}`
          : emp.ctpsDigital;
      } else if (u.includes('CPF')) {
        row[v] = emp.cpf;
      } else if (u.includes('RG') || u.includes('IDENTIDADE')) {
        row[v] = emp.rgOrgaoEmissor ? `${emp.rg} ${emp.rgOrgaoEmissor}`.trim() : emp.rg;
      } else if (u.includes('NACIONALIDADE')) {
        row[v] = emp.nacionalidade;
      } else if (u.includes('ESTADO CIVIL')) {
        row[v] = emp.estadoCivil;
      } else if (u.includes('CARGO') || u.includes('FUNÇÃO') || u.includes('FUNCAO')) {
        row[v] = emp.cargo;
      } else if (u.includes('ENDEREÇO') || u.includes('ENDERECO') || u.includes('RESIDÊNCIA') || u.includes('RESIDENCIA')) {
        row[v] = emp.endereco;
      } else if (u.includes('SALÁRIO') || u.includes('SALARIO')) {
        row[v] = emp.salario;
      } else if (u.includes('ADMISSÃO') || u.includes('ADMISSAO')) {
        row[v] = emp.dataAdmissao;
      } else if (u.includes('NASCIMENTO')) {
        row[v] = emp.dataNascimento;
      } else if (u.includes('HORÁRIO') || u.includes('HORARIO')) {
        row[v] = emp.horarioTrabalho;
      } else if (u.includes('PIS')) {
        row[v] = emp.pis;
      } else if (u.includes('CBO')) {
        row[v] = emp.cbo;
      } else {
        row[v] = '';
      }
    }
    return row;
  });

  return { globalData, collaborators };
}
