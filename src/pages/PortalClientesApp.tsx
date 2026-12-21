import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  AlertTriangle,
  FileSignature,
  Receipt,
  Download,
  FileText,
  Printer,
  CheckCircle2,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  UserCheck,
  Building2,
  CalendarClock,
  Zap,
  Loader2,
} from 'lucide-react';
import html2pdf from 'html2pdf.js';
import { LayoutRecibo } from '../LayoutRecibo';
import { CurrencyInput } from '../CurrencyInput';
import { CalculadoraHorasExtrasRecibo } from '../components/CalculadoraHorasExtrasRecibo';
import { calcularINSS_CLT, calcularIRRF } from '../utils/tributos';
import { DadosEmpresa, DadosFuncionario, Rubrica, ResultadoCalculo } from '../types';
import {
  TipoDesligamento,
  OpcaoReducaoArt488,
  DadosDesligamento,
  montarDocumentoDesligamento,
  gerarDocxDesligamento,
  gerarPdfDesligamento,
  triggerBlobDownload,
  DadosAdvertencia,
  HistoricoAdvertencia,
  getAdvertenciaFileNameBase,
  gerarDocxAdvertencia,
  gerarPdfAdvertencia,
  formatarDataBR,
  formatarDataExtenso,
  calcularPeriodoAvisoPrevio,
} from '../utils/portalDocumentos';

type AbaPortal = 'advertencia' | 'demissao' | 'recibo';

function getAssetUrl(fileName: string): string {
  const base = import.meta.env.BASE_URL || '/';
  if (base === './' || base === '') {
    return `./${fileName}`;
  }
  return `${base.endsWith('/') ? base : `${base}/`}${fileName}`;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysIso(iso: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, '0');
  const nd = String(dt.getDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

function printHtmlViaIframe(htmlContent: string) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(htmlContent);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) {
          document.body.removeChild(iframe);
        }
      }, 1500);
    }
  }, 400);
}

function ScaledA4Preview({
  baseWidth,
  children,
}: {
  baseWidth: number;
  children: React.ReactNode;
}) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [scaledHeight, setScaledHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const update = () => {
      const avail = outer.clientWidth;
      if (!avail) return;
      const nextScale = Math.min(1, avail / baseWidth);
      setScale(nextScale);
      const naturalHeight = inner.offsetHeight;
      if (naturalHeight > 0) {
        setScaledHeight(Math.ceil(naturalHeight * nextScale));
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [baseWidth]);

  return (
    <div
      ref={outerRef}
      className="relative w-full overflow-hidden"
      style={{ height: scaledHeight ? `${scaledHeight}px` : undefined }}
    >
      <div
        ref={innerRef}
        style={{
          position: 'absolute',
          top: 0,
          left: '50%',
          width: `${baseWidth}px`,
          transform: scale < 1 ? `translateX(-50%) scale(${scale})` : 'translateX(-50%)',
          transformOrigin: 'top center',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default function PortalClientesApp() {
  const [abaAtiva, setAbaAtiva] = useState<AbaPortal>('advertencia');
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  // ==========================================================================
  // ABA 1: ADVERTÊNCIA (Download estático Word e PDF)
  // ==========================================================================
  const [downloadingAdv, setDownloadingAdv] = useState<'docx' | 'pdf' | null>(null);
  const [dadosAdv, setDadosAdv] = useState<DadosAdvertencia>({
    empresaNome: '',
    empresaCnpj: '',
    empregadoNome: '',
    empregadoCpf: '',
    empregadoCargo: '',
    numeroAdvertencia: '',
    dataOcorrencia: '',
    horarioOcorrencia: '',
    localOcorrencia: '',
    descricaoOcorrencia: '',
    historico: '',
    datasAnteriores: '',
    cidadeUf: 'Rio Verde/GO',
    dataDocumento: getTodayIso(),
  });

  const advPreenchida = useMemo(() => {
    return Boolean(
      dadosAdv.empresaNome.trim() ||
        dadosAdv.empresaCnpj.trim() ||
        dadosAdv.empregadoNome.trim() ||
        dadosAdv.empregadoCpf.trim() ||
        dadosAdv.empregadoCargo.trim() ||
        dadosAdv.numeroAdvertencia.trim() ||
        dadosAdv.dataOcorrencia.trim() ||
        dadosAdv.horarioOcorrencia.trim() ||
        dadosAdv.localOcorrencia.trim() ||
        dadosAdv.descricaoOcorrencia.trim() ||
        dadosAdv.historico ||
        dadosAdv.datasAnteriores.trim() ||
        dadosAdv.dataDocumento.trim() ||
        (dadosAdv.cidadeUf.trim() && dadosAdv.cidadeUf.trim() !== 'Rio Verde/GO')
    );
  }, [dadosAdv]);

  const handleLimparAdvertencia = () => {
    setDadosAdv({
      empresaNome: '',
      empresaCnpj: '',
      empregadoNome: '',
      empregadoCpf: '',
      empregadoCargo: '',
      numeroAdvertencia: '',
      dataOcorrencia: '',
      horarioOcorrencia: '',
      localOcorrencia: '',
      descricaoOcorrencia: '',
      historico: '',
      datasAnteriores: '',
      cidadeUf: 'Rio Verde/GO',
      dataDocumento: '',
    });
    showToast('Campos limpos! O modelo está pronto para download em branco.', 'success');
  };

  const handleDownloadAdvertencia = async (formato: 'docx' | 'pdf') => {
    setDownloadingAdv(formato);
    const fileBase = getAdvertenciaFileNameBase(dadosAdv);
    const fileName = `${fileBase}.${formato}`;
    try {
      if (!advPreenchida) {
        const staticName =
          formato === 'docx'
            ? 'Modelo_Aviso_de_Advertencia.docx'
            : 'Modelo_Aviso_de_Advertencia.pdf';
        const url = getAssetUrl(staticName);
        const res = await fetch(url);
        if (res.ok) {
          const blob = await res.blob();
          triggerBlobDownload(blob, staticName);
          showToast(`Download de ${staticName} iniciado!`, 'success');
          return;
        }
      }

      const blob =
        formato === 'docx'
          ? await gerarDocxAdvertencia(dadosAdv)
          : await gerarPdfAdvertencia(dadosAdv);
      triggerBlobDownload(blob, fileName);
      showToast(
        formato === 'docx'
          ? 'Advertência em Word (.docx) baixada com sucesso!'
          : 'Advertência em PDF (.pdf) baixada com sucesso!',
        'success'
      );
    } catch (err) {
      console.error('Erro ao gerar advertência:', err);
      showToast('Não foi possível gerar o documento. Tente novamente.', 'error');
    } finally {
      setDownloadingAdv(null);
    }
  };

  const handleImprimirAdvertencia = () => {
    const previewEl = document.getElementById('portal-advertencia-preview');
    if (!previewEl) return;
    printHtmlViaIframe(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="UTF-8" />
          <title>${getAdvertenciaFileNameBase(dadosAdv)}</title>
          <style>
            @page { size: A4 portrait; margin: 15mm; }
            body { margin: 0; padding: 0; background: #fff; color: #111; font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          </style>
        </head>
        <body>${previewEl.innerHTML}</body>
      </html>
    `);
  };

  // ==========================================================================
  // ABA 2: DEMISSÃO / DESLIGAMENTO (4 TERMOS)
  // ==========================================================================
  const [iniciativa, setIniciativa] = useState<'empregado' | 'empresa'>('empregado');
  const [cumpreAviso, setCumpreAviso] = useState<'cumprindo' | 'sem_cumprir'>('cumprindo');
  const [gerandoDeslig, setGerandoDeslig] = useState<'docx' | 'pdf' | null>(null);

  const tipoDesligamento: TipoDesligamento = useMemo(() => {
    if (iniciativa === 'empregado' && cumpreAviso === 'cumprindo') return 'pedido_com_aviso';
    if (iniciativa === 'empregado' && cumpreAviso === 'sem_cumprir') return 'pedido_sem_aviso';
    if (iniciativa === 'empresa' && cumpreAviso === 'cumprindo') return 'empresa_com_aviso';
    return 'empresa_sem_aviso';
  }, [iniciativa, cumpreAviso]);

  const [dadosDeslig, setDadosDeslig] = useState<Omit<DadosDesligamento, 'tipo'>>({
    empresaNome: '',
    empresaCnpj: '',
    empregadoNome: '',
    empregadoCpf: '',
    empregadoCargo: '',
    cidadeUf: 'Rio Verde/GO',
    dataDocumento: getTodayIso(),
    dataDesligamento: getTodayIso(),
    opcaoReducao: '',
  });

  const periodoAvisoAuto = useMemo(
    () => calcularPeriodoAvisoPrevio(dadosDeslig.dataDocumento),
    [dadosDeslig.dataDocumento]
  );

  const documentoAtual = useMemo(
    () => montarDocumentoDesligamento({ ...dadosDeslig, tipo: tipoDesligamento }),
    [dadosDeslig, tipoDesligamento]
  );

  const handleLimparDesligamento = () => {
    setDadosDeslig({
      empresaNome: '',
      empresaCnpj: '',
      empregadoNome: '',
      empregadoCpf: '',
      empregadoCargo: '',
      cidadeUf: 'Rio Verde/GO',
      dataDocumento: '',
      dataDesligamento: '',
      opcaoReducao: '',
    });
    showToast('Campos limpos! O documento está pronto para download em branco.', 'success');
  };

  const handleBaixarDesligamento = async (formato: 'docx' | 'pdf') => {
    setGerandoDeslig(formato);
    try {
      if (formato === 'docx') {
        const blob = await gerarDocxDesligamento(documentoAtual);
        triggerBlobDownload(blob, `${documentoAtual.fileNameBase}.docx`);
        showToast('Documento Word (.docx) baixado com sucesso!', 'success');
      } else {
        const blob = await gerarPdfDesligamento(documentoAtual);
        triggerBlobDownload(blob, `${documentoAtual.fileNameBase}.pdf`);
        showToast('Documento PDF (.pdf) baixado com sucesso!', 'success');
      }
    } catch (err) {
      console.error('Erro ao gerar documento:', err);
      showToast('Não foi possível gerar o documento. Tente novamente.', 'error');
    } finally {
      setGerandoDeslig(null);
    }
  };

  const handleImprimirDesligamento = () => {
    const previewEl = document.getElementById('portal-desligamento-preview');
    if (!previewEl) return;
    printHtmlViaIframe(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="UTF-8" />
          <title>${documentoAtual.fileNameBase}</title>
          <style>
            @page { size: A4 portrait; margin: 15mm; }
            body { margin: 0; padding: 0; background: #fff; color: #111; font-family: Arial, Helvetica, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          </style>
        </head>
        <body>${previewEl.innerHTML}</body>
      </html>
    `);
  };

  const resumoTermoAtivo = useMemo(() => {
    switch (tipoDesligamento) {
      case 'pedido_com_aviso':
        return {
          badge: 'TERMO 1 DE 4',
          titulo: 'Pedido de Demissão — Cumprindo Aviso Prévio',
          descricao: 'Empregado solicita o desligamento e cumprirá o aviso prévio trabalhado de 30 dias (art. 487 da CLT).',
        };
      case 'pedido_sem_aviso':
        return {
          badge: 'TERMO 2 DE 4',
          titulo: 'Pedido de Demissão — Sem Cumprir Aviso Prévio',
          descricao: 'Empregado solicita o desligamento imediato sem cumprimento do aviso prévio (art. 487, § 2º, da CLT).',
        };
      case 'empresa_com_aviso':
        return {
          badge: 'TERMO 3 DE 4',
          titulo: 'Aviso Prévio do Empregador — Trabalhado (Cumprindo Aviso)',
          descricao: 'Empresa comunica dispensa sem justa causa com aviso prévio trabalhado e opção de redução de jornada (art. 488 da CLT).',
        };
      case 'empresa_sem_aviso':
        return {
          badge: 'TERMO 4 DE 4',
          titulo: 'Aviso Prévio do Empregador — Indenizado (Sem Cumprir Aviso)',
          descricao: 'Empresa comunica dispensa sem justa causa com desligamento imediato e aviso prévio indenizado (art. 487, § 1º, da CLT).',
        };
    }
  }, [tipoDesligamento]);

  // ==========================================================================
  // ABA 3: RECIBO DE PAGAMENTO (SOMENTE SALÁRIO — SEM PRÓ-LABORE E SEM TRCT)
  // ==========================================================================
  const [reciboStep, setReciboStep] = useState<1 | 2 | 3>(1);
  const [isExportingReciboPdf, setIsExportingReciboPdf] = useState(false);

  const [dadosEmpresa, setDadosEmpresa] = useState<DadosEmpresa>({
    nome: '',
    cnpj: '',
    endereco: '',
    mesAno: `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`,
    mesAnoFinal: '',
    geracaoEmLote: false,
    tipoRecibo: 'salario', // Fixo: somente recibo de salário (sem pró-labore)
    calcularTributos: false,
    calcularINSS: true,
    calcularIRRF: true,
    calcularFGTS: true,
  });

  const [dadosFuncionario, setDadosFuncionario] = useState<DadosFuncionario>({
    codigo: '001',
    nome: '',
    funcao: '',
    cbo: '',
    numeroDependentes: 0,
    salarioBaseContratual: 0,
    diasTrabalhados: 30,
  });

  const [rubricas, setRubricas] = useState<Rubrica[]>([
    { codigo: 2001, descricao: 'DIAS NORMAIS', referencia: '30', valor: 0, tipo: 'provento' },
  ]);

  const applyMesAnoMask = (val: string) => {
    if (!val) return '';
    const clean = val.trim();
    if (/^\d{4}-\d{1,2}$/.test(clean)) {
      const [y, m] = clean.split('-');
      return `${m.padStart(2, '0')}/${y}`;
    }
    if (clean.length === 2 && clean.endsWith('/') && /^\d$/.test(clean[0])) {
      return `0${clean[0]}/`;
    }
    if (clean.includes('/')) {
      const parts = clean.split('/');
      if (parts.length === 2 && parts[0].length === 1 && parts[1].length === 4) {
        return `0${parts[0]}/${parts[1]}`;
      }
    }
    const digits = clean.replace(/\D/g, '').slice(0, 6);
    if (digits.length <= 2) return digits;
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  };

  const mesesToRender = useMemo(() => {
    if (!dadosEmpresa.geracaoEmLote || !dadosEmpresa.mesAnoFinal) return [dadosEmpresa.mesAno];

    const parseMesAnoInput = (val: string) => {
      if (!val) return null;
      if (val.includes('-') && val.split('-').length === 2 && val.split('-')[0].length === 4) return val;
      if (val.includes('/')) {
        const parts = val.split('/');
        if (parts.length === 2) {
          const [m, y] = parts;
          if (m && y && y.length === 4) return `${y}-${m.padStart(2, '0')}`;
        }
      }
      return null;
    };

    const sVal = parseMesAnoInput(dadosEmpresa.mesAno);
    const eVal = parseMesAnoInput(dadosEmpresa.mesAnoFinal);
    if (!sVal || !eVal) return [dadosEmpresa.mesAno];

    const start = new Date(`${sVal}-01T00:00:00`);
    const end = new Date(`${eVal}-01T00:00:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [dadosEmpresa.mesAno];

    const months: string[] = [];
    const cur = new Date(start);
    let guard = 0;
    while (cur <= end && guard < 36) {
      months.push(`${String(cur.getMonth() + 1).padStart(2, '0')}/${cur.getFullYear()}`);
      cur.setMonth(cur.getMonth() + 1);
      guard++;
    }
    return months.length > 0 ? months : [dadosEmpresa.mesAno];
  }, [dadosEmpresa.geracaoEmLote, dadosEmpresa.mesAno, dadosEmpresa.mesAnoFinal]);

  const resultados: ResultadoCalculo = useMemo(() => {
    const baseINSS = rubricas.filter((r) => r.tipo === 'provento').reduce((a, c) => a + c.valor, 0);
    const valorINSS =
      !dadosEmpresa.calcularTributos || !dadosEmpresa.calcularINSS ? 0 : calcularINSS_CLT(baseINSS);
    const resIRRF =
      !dadosEmpresa.calcularTributos || !dadosEmpresa.calcularIRRF
        ? { valor: 0, faixa: '', baseCalculo: 0 }
        : calcularIRRF(baseINSS, valorINSS, dadosFuncionario.numeroDependentes || 0);

    const descontosManuais = rubricas.filter((r) => r.tipo === 'desconto').reduce((a, c) => a + c.valor, 0);
    const totalDescontos = descontosManuais + valorINSS + resIRRF.valor;
    const liquidoReceber = Math.max(0, baseINSS - totalDescontos);

    return {
      totalVencimentos: baseINSS,
      totalDescontos,
      liquidoReceber,
      baseINSS: dadosEmpresa.calcularTributos && dadosEmpresa.calcularINSS ? baseINSS : 0,
      valorINSS,
      baseIRRF: dadosEmpresa.calcularTributos && dadosEmpresa.calcularIRRF ? resIRRF.baseCalculo : 0,
      valorIRRF: resIRRF.valor,
      faixaIRRF: resIRRF.faixa,
      salarioBase: dadosFuncionario.salarioBaseContratual || 0,
      baseFGTS: dadosEmpresa.calcularTributos && dadosEmpresa.calcularFGTS ? baseINSS : 0,
      valorFGTS:
        dadosEmpresa.calcularTributos && dadosEmpresa.calcularFGTS
          ? Math.round(baseINSS * 0.08 * 100) / 100
          : 0,
    };
  }, [rubricas, dadosEmpresa, dadosFuncionario.numeroDependentes, dadosFuncionario.salarioBaseContratual]);

  const todasRubricas: Rubrica[] = useMemo(() => {
    return [
      ...rubricas,
      ...(dadosEmpresa.calcularTributos && dadosEmpresa.calcularINSS && resultados.valorINSS > 0
        ? [{ codigo: 998, descricao: 'I.N.S.S.', referencia: 'CLT', valor: resultados.valorINSS, tipo: 'desconto' as const }]
        : []),
      ...(dadosEmpresa.calcularTributos && dadosEmpresa.calcularIRRF && resultados.valorIRRF > 0
        ? [{ codigo: 999, descricao: 'I.R.R.F.', referencia: resultados.faixaIRRF, valor: resultados.valorIRRF, tipo: 'desconto' as const }]
        : []),
    ];
  }, [rubricas, dadosEmpresa, resultados]);

  const handleImprimirRecibo = () => {
    const printEl = document.getElementById('portal-recibo-print-area');
    if (!printEl) return;
    const mesRef = dadosEmpresa.geracaoEmLote ? 'LOTE' : dadosEmpresa.mesAno || 'RECIBO';
    const nomeFormatado = dadosFuncionario.nome?.trim() || 'FUNCIONARIO';
    const docTitle = `RECIBO DE PAGAMENTO ${mesRef} ${nomeFormatado}`.toUpperCase();

    printHtmlViaIframe(`
      <!DOCTYPE html>
      <html lang="pt-BR">
        <head>
          <meta charset="UTF-8" />
          <title>${docTitle}</title>
          <style>
            @media print {
              @page { size: A4 portrait; margin: 5mm; }
              body { margin: 0; background: white; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-family: Arial, Helvetica, sans-serif; }
            }
            body { margin: 0; background: white; font-family: Arial, Helvetica, sans-serif; }
          </style>
        </head>
        <body>
          <div style="display:flex; flex-direction:column; gap:16px;">
            ${printEl.innerHTML}
          </div>
        </body>
      </html>
    `);
  };

  const handleBaixarReciboPdf = async () => {
    const printEl = document.getElementById('portal-recibo-print-area');
    if (!printEl) return;
    setIsExportingReciboPdf(true);
    let tempHost: HTMLDivElement | null = null;
    try {
      const mesRef = (dadosEmpresa.geracaoEmLote ? 'LOTE' : dadosEmpresa.mesAno || 'MES').replace(/\//g, '-');
      const nomeSlug = (dadosFuncionario.nome?.trim() || 'FUNCIONARIO')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_');

      // Clona fora da tela sem transform scale para garantir PDF A4 em resolução 1:1 no mobile
      tempHost = document.createElement('div');
      tempHost.style.position = 'fixed';
      tempHost.style.left = '-10000px';
      tempHost.style.top = '0';
      tempHost.style.width = '760px';
      tempHost.style.backgroundColor = '#ffffff';
      const clone = printEl.cloneNode(true) as HTMLElement;
      tempHost.appendChild(clone);
      document.body.appendChild(tempHost);

      const opt = {
        margin: [5, 5, 5, 5] as [number, number, number, number],
        filename: `Recibo_Pagamento_${mesRef}_${nomeSlug}.pdf`,
        image: { type: 'jpeg' as const, quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
        pagebreak: { mode: ['css', 'legacy'] },
      };

      await html2pdf().set(opt).from(clone).save();
      showToast('Recibo em PDF baixado com sucesso!', 'success');
    } catch (err) {
      console.error('Erro ao baixar recibo PDF:', err);
      showToast('Erro ao gerar PDF direto. Use o botão Imprimir / Salvar PDF.', 'error');
    } finally {
      if (tempHost && document.body.contains(tempHost)) {
        document.body.removeChild(tempHost);
      }
      setIsExportingReciboPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-indigo-500 selection:text-white flex flex-col">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-3 left-3 right-3 sm:top-5 sm:left-auto sm:right-5 sm:max-w-md z-50 px-4 py-3 rounded-xl border flex items-center gap-3 shadow-2xl transition-all ${
            toast.type === 'success'
              ? 'bg-slate-900 border-emerald-500/70 text-emerald-400'
              : 'bg-slate-900 border-red-500/70 text-red-400'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0" />
          )}
          <span className="text-sm font-medium">{toast.message}</span>
        </div>
      )}

      {/* Top Bar — Padrão DP - Simples Contábil */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <img
              src={getAssetUrl('logo.png')}
              alt="Simples Assessoria"
              className="h-8 w-8 sm:h-9 sm:w-9 object-contain shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
            <div className="min-w-0">
              <h1 className="text-xs sm:text-base font-bold text-white uppercase tracking-tight leading-tight truncate">
                Simples Assessoria — Departamento Pessoal
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Portal de Modelos e Documentos Trabalhistas
              </p>
            </div>
          </div>

          {/* Seletor de Módulos (3 colunas no mobile, inline no desktop — sem corte) */}
          <nav className="grid grid-cols-3 md:flex items-center gap-1 sm:gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 w-full md:w-auto">
            <button
              type="button"
              onClick={() => setAbaAtiva('advertencia')}
              className={`px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                abaAtiva === 'advertencia'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">Advertência</span>
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('demissao')}
              className={`px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                abaAtiva === 'demissao'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <FileSignature className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden truncate">Demissão</span>
              <span className="hidden sm:inline whitespace-nowrap">Demissão / Aviso</span>
            </button>
            <button
              type="button"
              onClick={() => setAbaAtiva('recibo')}
              className={`px-2 sm:px-3.5 py-2 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-wide transition-colors flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 cursor-pointer ${
                abaAtiva === 'recibo'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
              }`}
            >
              <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="sm:hidden truncate">Recibo</span>
              <span className="hidden sm:inline whitespace-nowrap">Recibo de Salário</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-8">
        {/* ================================================================ */}
        {/* ABA 1: MODELO DE ADVERTÊNCIA (WORD + PDF)                        */}
        {/* ================================================================ */}
        {abaAtiva === 'advertencia' && (
          <div className="space-y-4 sm:space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                  Modelo Oficial — Preenchível ou em Branco
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white">
                  Aviso de Advertência ao Empregado
                </h2>
                <p className="text-sm text-slate-400 max-w-2xl">
                  Preencha os campos abaixo para baixar o aviso já pronto em <strong className="text-slate-200">Word (.docx)</strong> ou <strong className="text-slate-200">PDF (.pdf)</strong>, ou deixe em branco para baixar o modelo com linhas para preenchimento manual.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadAdvertencia('docx')}
                  className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs uppercase transition-colors shadow-lg shadow-indigo-600/20 cursor-pointer"
                >
                  {downloadingAdv === 'docx' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileText className="w-4 h-4 shrink-0" />
                  )}
                  <span className="sm:hidden">Word</span>
                  <span className="hidden sm:inline">Baixar Word (.docx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadAdvertencia('pdf')}
                  className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs uppercase transition-colors cursor-pointer"
                >
                  {downloadingAdv === 'pdf' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 text-indigo-400 shrink-0" />
                  )}
                  <span className="sm:hidden">PDF</span>
                  <span className="hidden sm:inline">Baixar PDF (.pdf)</span>
                </button>
                <button
                  type="button"
                  onClick={handleImprimirAdvertencia}
                  className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs uppercase transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  Imprimir
                </button>
              </div>
            </div>

            {/* Formulário Preenchível (Opcional) */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-indigo-400 uppercase">
                    Dados para Preenchimento (Opcional)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Preencha os dados para baixar a advertência pronta ou clique em &quot;Deixar em branco&quot; para baixar o modelo padrão com linhas.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLimparAdvertencia}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700/70 text-xs font-medium text-slate-300 hover:text-white hover:border-indigo-500/60 transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Deixar em branco
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Empresa
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: EMPRESA EXEMPLO LTDA"
                    value={dadosAdv.empresaNome}
                    onChange={(e) =>
                      setDadosAdv({ ...dadosAdv, empresaNome: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    CNPJ
                  </label>
                  <input
                    type="text"
                    placeholder="00.000.000/0001-00"
                    value={dadosAdv.empresaCnpj}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, empresaCnpj: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Empregado(a)
                  </label>
                  <input
                    type="text"
                    placeholder="Nome completo"
                    value={dadosAdv.empregadoNome}
                    onChange={(e) =>
                      setDadosAdv({ ...dadosAdv, empregadoNome: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    CPF
                  </label>
                  <input
                    type="text"
                    placeholder="000.000.000-00"
                    value={dadosAdv.empregadoCpf}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, empregadoCpf: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Cargo / Função
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: OPERADOR DE CAIXA"
                    value={dadosAdv.empregadoCargo}
                    onChange={(e) =>
                      setDadosAdv({ ...dadosAdv, empregadoCargo: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Advertência nº
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 01/2026"
                    value={dadosAdv.numeroAdvertencia}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, numeroAdvertencia: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Data da Ocorrência
                  </label>
                  <input
                    type="date"
                    value={dadosAdv.dataOcorrencia}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, dataOcorrencia: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 [color-scheme:dark] focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Horário
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: 14:30"
                    value={dadosAdv.horarioOcorrencia}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, horarioOcorrencia: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Local da Ocorrência
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Setor de Produção / Sede da Empresa"
                    value={dadosAdv.localOcorrencia}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, localOcorrencia: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Histórico Disciplinar
                  </label>
                  <select
                    value={dadosAdv.historico}
                    onChange={(e) =>
                      setDadosAdv({
                        ...dadosAdv,
                        historico: e.target.value as HistoricoAdvertencia,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">Deixar em branco</option>
                    <option value="primeira">Primeira ocorrência</option>
                    <option value="reincidencia">Reincidência</option>
                  </select>
                </div>

                {dadosAdv.historico === 'reincidencia' && (
                  <div className="lg:col-span-3">
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Datas das Advertências Anteriores
                    </label>
                    <input
                      type="text"
                      placeholder="Ex: 10/01/2026 - 18/02/2026"
                      value={dadosAdv.datasAnteriores}
                      onChange={(e) =>
                        setDadosAdv({ ...dadosAdv, datasAnteriores: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="md:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Descrição da Ocorrência (se deixar em branco, gera 5 linhas para preencher à mão)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Descreva objetivamente o ocorrido (ex.: atraso injustificado, ausência sem justificativa, descumprimento de norma interna)..."
                    value={dadosAdv.descricaoOcorrencia}
                    onChange={(e) =>
                      setDadosAdv({ ...dadosAdv, descricaoOcorrencia: e.target.value })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none resize-y"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Cidade / UF
                  </label>
                  <input
                    type="text"
                    placeholder="Rio Verde/GO"
                    value={dadosAdv.cidadeUf}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, cidadeUf: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Data do Documento
                  </label>
                  <input
                    type="date"
                    value={dadosAdv.dataDocumento}
                    onChange={(e) => setDadosAdv({ ...dadosAdv, dataDocumento: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 [color-scheme:dark] focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Prévia visual em tempo real do modelo A4 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3 sm:mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Prévia em Tempo Real (Formato A4)
                </span>
                <span className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {getAdvertenciaFileNameBase(dadosAdv)}.docx / .pdf
                </span>
              </div>

              <ScaledA4Preview baseWidth={794}>
                <div
                  id="portal-advertencia-preview"
                  style={{
                    width: '794px',
                    minHeight: '1040px',
                    margin: '0 auto',
                    backgroundColor: '#ffffff',
                    color: '#111111',
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    fontSize: '14px',
                    lineHeight: '1.6',
                    padding: '64px 68px 48px 68px',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
                    borderRadius: '4px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <h3
                      style={{
                        textAlign: 'center',
                        fontWeight: 700,
                        fontSize: '18px',
                        marginBottom: '36px',
                        letterSpacing: '0.3px',
                      }}
                    >
                      AVISO DE ADVERTÊNCIA AO EMPREGADO
                    </h3>

                    <div style={{ fontWeight: 700, marginBottom: '24px' }}>
                      <p style={{ marginBottom: '10px' }}>
                        Empresa: {dadosAdv.empresaNome.trim() || '___________________________________'} &nbsp;CNPJ:{' '}
                        {dadosAdv.empresaCnpj.trim() || '_________________________'}
                      </p>
                      <p style={{ marginBottom: '10px' }}>
                        Empregado(a): {dadosAdv.empregadoNome.trim() || '___________________________________'} &nbsp;CPF:{' '}
                        {dadosAdv.empregadoCpf.trim() || '______________________'}
                      </p>
                      <p style={{ marginBottom: '10px' }}>
                        Cargo/Função: {dadosAdv.empregadoCargo.trim() || '__________________________'} &nbsp;Advertência nº:{' '}
                        {dadosAdv.numeroAdvertencia.trim() || '___________________'}
                      </p>
                    </div>

                    <p style={{ textAlign: 'justify', marginBottom: '18px' }}>
                      Pelo presente instrumento, fica Vossa Senhoria formalmente ADVERTIDO(A) em razão da(s) falta(s) discriminada(s) abaixo:
                    </p>

                    <p style={{ fontWeight: 700, marginBottom: '8px' }}>1. Descrição da ocorrência</p>
                    <p style={{ marginBottom: '14px' }}>
                      Data da ocorrência: {formatarDataBR(dadosAdv.dataOcorrencia)} &nbsp;&nbsp; Horário:{' '}
                      {dadosAdv.horarioOcorrencia.trim() || '________'} &nbsp;&nbsp; Local:{' '}
                      {dadosAdv.localOcorrencia.trim() || '________________________'}
                    </p>

                    {dadosAdv.descricaoOcorrencia.trim() ? (
                      <div
                        style={{
                          textAlign: 'justify',
                          whiteSpace: 'pre-wrap',
                          minHeight: '96px',
                          padding: '8px 0',
                        }}
                      >
                        {dadosAdv.descricaoOcorrencia}
                      </div>
                    ) : (
                      [0, 1, 2, 3, 4].map((lineIdx) => (
                        <div
                          key={lineIdx}
                          style={{
                            borderBottom: '1px solid #999999',
                            height: '28px',
                            width: '100%',
                          }}
                        />
                      ))
                    )}

                    <p style={{ fontWeight: 700, marginTop: '24px', marginBottom: '8px' }}>
                      2. Histórico disciplinar (se houver)
                    </p>
                    <p style={{ marginBottom: '6px' }}>
                      <strong>{dadosAdv.historico === 'primeira' ? '( X ) ' : '(   ) '}</strong>
                      Primeira ocorrência
                    </p>
                    <p style={{ marginBottom: '20px' }}>
                      <strong>{dadosAdv.historico === 'reincidencia' ? '( X ) ' : '(   ) '}</strong>
                      Reincidência — Advertência(s) anterior(es) em:{' '}
                      {dadosAdv.datasAnteriores.trim() || '___/___/____ - ___/___/____ - ___/___/____'}
                    </p>

                    <p style={{ textAlign: 'justify', marginBottom: '26px' }}>
                      Esperamos que, doravante, Vossa Senhoria observe rigorosamente as normas internas e legais aplicáveis, evitando a reincidência da conduta ora registrada. A reiteração de faltas poderá acarretar a aplicação de penalidades mais severas, incluindo suspensão disciplinar e, em caso de nova reincidência, rescisão do contrato de trabalho por justa causa, nos termos do art. 482 da CLT.
                    </p>

                    <p style={{ marginBottom: '56px' }}>
                      {(dadosAdv.cidadeUf || '').trim() || 'Rio Verde/GO'},{' '}
                      {formatarDataExtenso(dadosAdv.dataDocumento)}.
                    </p>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '32px',
                        textAlign: 'center',
                        marginBottom: '48px',
                      }}
                    >
                      <div>
                        <div style={{ borderTop: '1px solid #111', paddingTop: '6px', margin: '0 24px' }}>
                          <div style={{ fontWeight: 700 }}>Empregador</div>
                          {dadosAdv.empresaNome.trim() && (
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                              {dadosAdv.empresaNome.trim()}
                            </div>
                          )}
                        </div>
                      </div>
                      <div>
                        <div style={{ borderTop: '1px solid #111', paddingTop: '6px', margin: '0 24px' }}>
                          <div style={{ fontWeight: 700 }}>Empregado(a)</div>
                          {dadosAdv.empregadoNome.trim() && (
                            <div style={{ fontSize: '12px', color: '#475569', marginTop: '2px' }}>
                              {dadosAdv.empregadoNome.trim()}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '32px',
                        textAlign: 'center',
                      }}
                    >
                      <div>
                        <div style={{ borderTop: '1px solid #111', paddingTop: '6px', margin: '0 24px' }}>
                          <div style={{ fontWeight: 700 }}>Testemunha 1</div>
                          <div style={{ marginTop: '4px', fontSize: '13px' }}>Nome: ________________________</div>
                          <div style={{ marginTop: '2px', fontSize: '13px' }}>CPF: _________________________</div>
                        </div>
                      </div>
                      <div>
                        <div style={{ borderTop: '1px solid #111', paddingTop: '6px', margin: '0 24px' }}>
                          <div style={{ fontWeight: 700 }}>Testemunha 2</div>
                          <div style={{ marginTop: '4px', fontSize: '13px' }}>Nome: ________________________</div>
                          <div style={{ marginTop: '2px', fontSize: '13px' }}>CPF: _________________________</div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div style={{ textAlign: 'center', marginTop: '40px', fontSize: '13px', color: '#333' }}>
                    ( &nbsp; ) Assinou &nbsp;-&nbsp; ( &nbsp; ) Recusou-se a assinar
                  </div>
                </div>
              </ScaledA4Preview>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* ABA 2: DEMISSÃO / AVISO PRÉVIO (4 TERMOS INTELIGENTES)           */}
        {/* ================================================================ */}
        {abaAtiva === 'demissao' && (
          <div className="space-y-4 sm:space-y-6">
            {/* Etapa 1: Perguntas Guiadas */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4 sm:space-y-6">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-400">
                  Gerador Automático — 4 Termos Trabalhistas
                </div>
                <h2 className="text-lg sm:text-2xl font-bold text-white mt-0.5 sm:mt-1">
                  Pedido de Demissão e Aviso Prévio
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Responda às duas perguntas abaixo para gerar automaticamente o documento exato em Word ou PDF.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                {/* Pergunta 1 */}
                <div className="space-y-2">
                  <label className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-300 block">
                    1. Quem está solicitando o desligamento?
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setIniciativa('empregado')}
                      className={`p-3 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        iniciativa === 'empregado'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <UserCheck className={`w-4 h-4 sm:w-5 sm:h-5 mb-1.5 sm:mb-2 ${iniciativa === 'empregado' ? 'text-indigo-400' : 'text-slate-500'}`} />
                      <div className="font-bold text-xs sm:text-sm leading-tight">O Empregado</div>
                      <div className="text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">Pedido de Demissão</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIniciativa('empresa')}
                      className={`p-3 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        iniciativa === 'empresa'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <Building2 className={`w-4 h-4 sm:w-5 sm:h-5 mb-1.5 sm:mb-2 ${iniciativa === 'empresa' ? 'text-indigo-400' : 'text-slate-500'}`} />
                      <div className="font-bold text-xs sm:text-sm leading-tight">A Empresa</div>
                      <div className="text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">Dispensa sem Justa Causa</div>
                    </button>
                  </div>
                </div>

                {/* Pergunta 2 */}
                <div className="space-y-2">
                  <label className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-300 block">
                    2. Haverá cumprimento do Aviso Prévio?
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
                    <button
                      type="button"
                      onClick={() => setCumpreAviso('cumprindo')}
                      className={`p-3 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        cumpreAviso === 'cumprindo'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <CalendarClock className={`w-4 h-4 sm:w-5 sm:h-5 mb-1.5 sm:mb-2 ${cumpreAviso === 'cumprindo' ? 'text-indigo-400' : 'text-slate-500'}`} />
                      <div className="font-bold text-xs sm:text-sm leading-tight">Cumprindo Aviso</div>
                      <div className="text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">Aviso Prévio Trabalhado</div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCumpreAviso('sem_cumprir')}
                      className={`p-3 sm:p-4 rounded-xl border text-left transition-all cursor-pointer ${
                        cumpreAviso === 'sem_cumprir'
                          ? 'bg-indigo-600/20 border-indigo-500 text-white shadow-lg shadow-indigo-600/10'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      <Zap className={`w-4 h-4 sm:w-5 sm:h-5 mb-1.5 sm:mb-2 ${cumpreAviso === 'sem_cumprir' ? 'text-indigo-400' : 'text-slate-500'}`} />
                      <div className="font-bold text-xs sm:text-sm leading-tight">Sem Cumprir Aviso</div>
                      <div className="text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">
                        {iniciativa === 'empregado' ? 'Desligamento Imediato' : 'Aviso Prévio Indenizado'}
                      </div>
                    </button>
                  </div>
                </div>
              </div>

              {/* Banner do Termo Selecionado */}
              <div className="bg-slate-950 border border-indigo-500/40 rounded-xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-indigo-400">
                    {resumoTermoAtivo.badge} — DOCUMENTO SELECIONADO
                  </span>
                  <h3 className="text-sm sm:text-base font-bold text-white mt-0.5">
                    {resumoTermoAtivo.titulo}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">{resumoTermoAtivo.descricao}</p>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-2.5 w-full md:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => handleBaixarDesligamento('docx')}
                    className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs uppercase transition-colors cursor-pointer"
                  >
                    {gerandoDeslig === 'docx' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileText className="w-4 h-4 shrink-0" />
                    )}
                    <span className="sm:hidden">Word</span>
                    <span className="hidden sm:inline">Baixar Word (.docx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBaixarDesligamento('pdf')}
                    className="flex items-center justify-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-xs uppercase transition-colors cursor-pointer"
                  >
                    {gerandoDeslig === 'pdf' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 text-indigo-400 shrink-0" />
                    )}
                    <span className="sm:hidden">PDF</span>
                    <span className="hidden sm:inline">Baixar PDF (.pdf)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleImprimirDesligamento}
                    className="col-span-2 sm:col-span-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs uppercase transition-colors cursor-pointer"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    Imprimir
                  </button>
                </div>
              </div>
            </div>

            {/* Etapa 2: Dados opcionais para preenchimento */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-indigo-400 uppercase">
                    Dados para Preenchimento (Opcional)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Preencha os dados para gerar o termo pronto ou deixe em branco para baixar o modelo com linhas de preenchimento manual.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLimparDesligamento}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700/70 text-xs font-medium text-slate-300 hover:text-white hover:border-indigo-500/60 transition-colors cursor-pointer self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Deixar em branco
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Razão Social / Nome da Empresa
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: EMPRESA EXEMPLO LTDA"
                    value={dadosDeslig.empresaNome}
                    onChange={(e) =>
                      setDadosDeslig({ ...dadosDeslig, empresaNome: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    CNPJ da Empresa
                  </label>
                  <input
                    type="text"
                    placeholder="00.000.000/0001-00"
                    value={dadosDeslig.empresaCnpj}
                    onChange={(e) => setDadosDeslig({ ...dadosDeslig, empresaCnpj: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Nome do(a) Empregado(a)
                  </label>
                  <input
                    type="text"
                    placeholder="Nome completo"
                    value={dadosDeslig.empregadoNome}
                    onChange={(e) =>
                      setDadosDeslig({ ...dadosDeslig, empregadoNome: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    CPF do(a) Empregado(a)
                  </label>
                  <input
                    type="text"
                    placeholder="000.000.000-00"
                    value={dadosDeslig.empregadoCpf}
                    onChange={(e) => setDadosDeslig({ ...dadosDeslig, empregadoCpf: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Cargo / Função
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: AUXILIAR ADMINISTRATIVO"
                    value={dadosDeslig.empregadoCargo}
                    onChange={(e) =>
                      setDadosDeslig({ ...dadosDeslig, empregadoCargo: e.target.value.toUpperCase() })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 uppercase focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Cidade / UF
                  </label>
                  <input
                    type="text"
                    placeholder="Rio Verde/GO"
                    value={dadosDeslig.cidadeUf}
                    onChange={(e) => setDadosDeslig({ ...dadosDeslig, cidadeUf: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                    Data do Documento (Assinatura)
                  </label>
                  <input
                    type="date"
                    value={dadosDeslig.dataDocumento}
                    onChange={(e) =>
                      setDadosDeslig({
                        ...dadosDeslig,
                        dataDocumento: e.target.value,
                        dataDesligamento: e.target.value,
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 [color-scheme:dark] focus:border-indigo-500 focus:outline-none"
                  />
                  {cumpreAviso === 'cumprindo' && dadosDeslig.dataDocumento && (
                    <p className="text-[11px] text-indigo-400 mt-1.5">
                      Aviso de 30 dias calculado automaticamente: <strong>{periodoAvisoAuto.inicio}</strong> a{' '}
                      <strong>{periodoAvisoAuto.termino}</strong>
                    </p>
                  )}
                </div>

                {cumpreAviso === 'sem_cumprir' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Data do Desligamento
                    </label>
                    <input
                      type="date"
                      value={dadosDeslig.dataDesligamento || ''}
                      onChange={(e) =>
                        setDadosDeslig({ ...dadosDeslig, dataDesligamento: e.target.value })
                      }
                      className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 [color-scheme:dark] focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}

                {tipoDesligamento === 'empresa_com_aviso' && (
                  <div className="lg:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 uppercase mb-1">
                      Opção de Redução de Jornada (Art. 488 CLT)
                    </label>
                    <select
                      value={dadosDeslig.opcaoReducao}
                      onChange={(e) =>
                        setDadosDeslig({
                          ...dadosDeslig,
                          opcaoReducao: e.target.value as OpcaoReducaoArt488,
                        })
                      }
                      className="w-full bg-slate-950 border border-slate-700/60 rounded-lg px-3 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Deixar em branco (empregado assinala à mão)</option>
                      <option value="2_horas">Redução de 2 (duas) horas diárias</option>
                      <option value="7_dias">Faltar 7 (sete) dias corridos ao final do aviso</option>
                    </select>
                  </div>
                )}
              </div>
            </div>

            {/* Prévia A4 em tempo real */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3 sm:mb-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Prévia em Tempo Real (Formato A4)
                </span>
                <span className="text-[11px] sm:text-xs text-slate-500 truncate">
                  {documentoAtual.fileNameBase}.docx / .pdf
                </span>
              </div>

              <ScaledA4Preview baseWidth={794}>
                <div
                  id="portal-desligamento-preview"
                  style={{
                    width: '794px',
                    minHeight: '960px',
                    margin: '0 auto',
                    backgroundColor: '#ffffff',
                    color: '#111111',
                    fontFamily: 'Arial, Helvetica, sans-serif',
                    fontSize: '13.5px',
                    lineHeight: '1.65',
                    padding: '60px 68px 48px 68px',
                    boxShadow: '0 20px 50px rgba(0,0,0,0.45)',
                    borderRadius: '4px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ textAlign: 'center', marginBottom: '22px' }}>
                      <h3 style={{ fontWeight: 700, fontSize: '18px', margin: 0, letterSpacing: '0.3px' }}>
                        {documentoAtual.titulo}
                      </h3>
                      {documentoAtual.subtitulo && (
                        <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#334155', marginTop: '4px' }}>
                          {documentoAtual.subtitulo}
                        </div>
                      )}
                    </div>

                    <div
                      style={{
                        borderTop: '1px solid #cbd5e1',
                        paddingTop: '16px',
                        marginBottom: '24px',
                      }}
                    >
                      {documentoAtual.cabecalhoLinhas.map((l, idx) => (
                        <div key={idx} style={{ marginBottom: '6px' }}>
                          <strong>{l.label}</strong> {l.valor}
                        </div>
                      ))}
                    </div>

                    {documentoAtual.paragrafos.map((p, idx) => (
                      <p key={idx} style={{ textAlign: 'justify', marginBottom: '14px' }}>
                        {p}
                      </p>
                    ))}

                    {documentoAtual.opcoes && documentoAtual.opcoes.length > 0 && (
                      <div style={{ margin: '12px 0 18px 8px' }}>
                        {documentoAtual.opcoes.map((op, idx) => (
                          <div key={idx} style={{ marginBottom: '8px', textAlign: 'justify' }}>
                            <strong>{op.marcado ? '( X ) ' : '(   ) '}</strong>
                            {op.texto}
                          </div>
                        ))}
                      </div>
                    )}

                    {documentoAtual.paragrafosPosOpcoes?.map((p, idx) => (
                      <p key={idx} style={{ textAlign: 'justify', marginBottom: '14px' }}>
                        {p}
                      </p>
                    ))}

                    <p style={{ marginTop: '28px', marginBottom: '60px' }}>
                      {documentoAtual.localData}
                    </p>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr',
                        gap: '32px',
                        textAlign: 'center',
                      }}
                    >
                      {documentoAtual.assinaturas.map((a, idx) => (
                        <div key={idx}>
                          <div style={{ borderTop: '1px solid #111', paddingTop: '6px', margin: '0 18px' }}>
                            <div style={{ fontWeight: 700, fontSize: '13px' }}>{a.titulo}</div>
                            {a.detalhe && (
                              <div style={{ fontSize: '11.5px', color: '#475569', marginTop: '2px' }}>
                                {a.detalhe}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {documentoAtual.incluirTestemunhas && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: '32px',
                          textAlign: 'center',
                          marginTop: '56px',
                        }}
                      >
                        {[1, 2].map((num) => (
                          <div key={num}>
                            <div style={{ borderTop: '1px solid #444', paddingTop: '6px', margin: '0 18px' }}>
                              <div style={{ fontWeight: 700, fontSize: '12.5px' }}>Testemunha {num}</div>
                              <div style={{ fontSize: '11.5px', color: '#333', marginTop: '4px' }}>
                                Nome: __________________________
                              </div>
                              <div style={{ fontSize: '11.5px', color: '#333', marginTop: '2px' }}>
                                CPF: ___________________________
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {documentoAtual.rodape && (
                    <div style={{ textAlign: 'center', marginTop: '36px', fontSize: '12.5px', color: '#333' }}>
                      {documentoAtual.rodape}
                    </div>
                  )}
                </div>
              </ScaledA4Preview>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* ABA 3: RECIBO DE PAGAMENTO (SÓ RECIBO — SEM PRÓ-LABORE E TRCT)   */}
        {/* ================================================================ */}
        {abaAtiva === 'recibo' && (
          <div className="space-y-4 sm:space-y-6 uppercase">
            {/* Barra de Etapas Livre (Padrão ReciboApp) */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Receipt className="w-4 h-4 sm:w-5 sm:h-5 text-indigo-400 shrink-0" />
                  Recibo de Pagamento de Salário
                </h2>
              </div>

              <div className="grid grid-cols-3 sm:flex items-center gap-1.5 sm:gap-4 text-[10px] sm:text-sm w-full sm:w-auto">
                {[
                  { id: 1 as const, label: 'EMPRESA', mobileLabel: 'EMPRESA' },
                  { id: 2 as const, label: 'FUNCIONÁRIO & RUBRICAS', mobileLabel: 'DADOS' },
                  { id: 3 as const, label: 'PRÉVIA & EXPORTAR', mobileLabel: 'PRÉVIA' },
                ].map((etapa) => (
                  <button
                    key={etapa.id}
                    type="button"
                    onClick={() => setReciboStep(etapa.id)}
                    className={`flex items-center justify-center sm:justify-start cursor-pointer transition-opacity py-1 sm:py-0 rounded-lg sm:rounded-none ${
                      reciboStep === etapa.id
                        ? 'text-indigo-400 font-bold bg-indigo-600/10 sm:bg-transparent'
                        : reciboStep > etapa.id
                        ? 'text-slate-200 opacity-80'
                        : 'text-slate-400 opacity-65 hover:opacity-100'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center mr-1.5 sm:mr-2 border text-[10px] sm:text-xs font-bold shrink-0 ${
                        reciboStep === etapa.id
                          ? 'border-indigo-500 bg-indigo-600/20 text-indigo-300'
                          : reciboStep > etapa.id
                          ? 'border-indigo-500/60 bg-slate-800 text-slate-200'
                          : 'border-slate-700 text-slate-400'
                      }`}
                    >
                      {etapa.id}
                    </div>
                    <span className="sm:hidden truncate">{etapa.mobileLabel}</span>
                    <span className="hidden sm:inline whitespace-nowrap">{etapa.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* ETAPA 1: DADOS DA EMPRESA */}
            {reciboStep === 1 && (
              <div className="max-w-4xl mx-auto bg-slate-900 border border-slate-800 p-4 sm:p-6 rounded-xl space-y-5 sm:space-y-6">
                <h3 className="text-lg font-bold text-indigo-400">Dados da Empresa</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">Nome da Empresa</label>
                    <input
                      type="text"
                      value={dadosEmpresa.nome}
                      onChange={(e) =>
                        setDadosEmpresa({ ...dadosEmpresa, nome: e.target.value.toUpperCase() })
                      }
                      className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-3 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">CNPJ</label>
                    <input
                      type="text"
                      placeholder="XX.XXX.XXX/XXXX-XX"
                      value={dadosEmpresa.cnpj}
                      onChange={(e) =>
                        setDadosEmpresa({ ...dadosEmpresa, cnpj: e.target.value.toUpperCase() })
                      }
                      className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-3 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-1 md:col-span-2">
                    <label className="block text-xs text-slate-300 mb-1">Endereço</label>
                    <input
                      type="text"
                      value={dadosEmpresa.endereco}
                      onChange={(e) =>
                        setDadosEmpresa({ ...dadosEmpresa, endereco: e.target.value.toUpperCase() })
                      }
                      className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-3 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div className="col-span-1 md:col-span-2 flex items-center mt-1">
                    <input
                      type="checkbox"
                      id="portalGeracaoEmLote"
                      checked={Boolean(dadosEmpresa.geracaoEmLote)}
                      onChange={(e) =>
                        setDadosEmpresa({ ...dadosEmpresa, geracaoEmLote: e.target.checked })
                      }
                      className="mr-2.5 w-4 h-4 accent-indigo-500"
                    />
                    <label htmlFor="portalGeracaoEmLote" className="text-xs font-bold text-slate-200 cursor-pointer">
                      GERAÇÃO EM LOTE (VÁRIOS MESES)
                    </label>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      {dadosEmpresa.geracaoEmLote ? 'Mês/Ano Inicial' : 'Mês/Ano de Referência'}
                    </label>
                    <input
                      type="text"
                      maxLength={7}
                      placeholder="mm/aaaa"
                      value={dadosEmpresa.mesAno}
                      onChange={(e) =>
                        setDadosEmpresa({ ...dadosEmpresa, mesAno: applyMesAnoMask(e.target.value) })
                      }
                      className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-3 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  {dadosEmpresa.geracaoEmLote && (
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Mês/Ano Final</label>
                      <input
                        type="text"
                        maxLength={7}
                        placeholder="mm/aaaa"
                        value={dadosEmpresa.mesAnoFinal || ''}
                        onChange={(e) =>
                          setDadosEmpresa({
                            ...dadosEmpresa,
                            mesAnoFinal: applyMesAnoMask(e.target.value),
                          })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-3 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Cálculo automático de tributos CLT (somente salário, sem pró-labore) */}
                  <div className="col-span-1 md:col-span-2 mt-2 p-4 border border-slate-700/50 rounded-lg bg-slate-950/60">
                    <div className="flex items-center">
                      <input
                        type="checkbox"
                        id="portalCalcularTributos"
                        checked={Boolean(dadosEmpresa.calcularTributos)}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDadosEmpresa({
                            ...dadosEmpresa,
                            calcularTributos: checked,
                            calcularINSS: checked ? true : dadosEmpresa.calcularINSS,
                            calcularIRRF: checked ? true : dadosEmpresa.calcularIRRF,
                            calcularFGTS: checked ? true : dadosEmpresa.calcularFGTS,
                          });
                        }}
                        className="mr-3 w-4 h-4 accent-indigo-500"
                      />
                      <label
                        htmlFor="portalCalcularTributos"
                        className="text-xs sm:text-sm font-bold text-slate-200 cursor-pointer"
                      >
                        CALCULAR E EXIBIR TRIBUTOS AUTOMATICAMENTE (INSS, IRRF E FGTS)
                      </label>
                    </div>

                    {dadosEmpresa.calcularTributos && (
                      <div className="pl-7 mt-4 pt-4 border-t border-slate-800 space-y-4">
                        <div className="flex flex-wrap gap-6">
                          <label className="flex items-center text-xs font-bold text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(dadosEmpresa.calcularINSS)}
                              onChange={(e) =>
                                setDadosEmpresa({ ...dadosEmpresa, calcularINSS: e.target.checked })
                              }
                              className="mr-2 w-4 h-4 accent-indigo-500"
                            />
                            INSS (CLT)
                          </label>
                          <label className="flex items-center text-xs font-bold text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(dadosEmpresa.calcularIRRF)}
                              onChange={(e) =>
                                setDadosEmpresa({ ...dadosEmpresa, calcularIRRF: e.target.checked })
                              }
                              className="mr-2 w-4 h-4 accent-indigo-500"
                            />
                            IRRF
                          </label>
                          <label className="flex items-center text-xs font-bold text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(dadosEmpresa.calcularFGTS)}
                              onChange={(e) =>
                                setDadosEmpresa({ ...dadosEmpresa, calcularFGTS: e.target.checked })
                              }
                              className="mr-2 w-4 h-4 accent-indigo-500"
                            />
                            FGTS (8%)
                          </label>
                        </div>

                        <div className="text-[11px] normal-case text-slate-400 bg-slate-900 p-4 rounded-lg border border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <span className="font-bold text-slate-200">INSS CLT (Progressivo):</span>
                            <ul className="list-disc pl-4 mt-1 space-y-0.5">
                              <li>Até R$ 1.621,00: 7,5%</li>
                              <li>De R$ 1.621,01 a R$ 2.902,84: 9%</li>
                              <li>De R$ 2.902,85 a R$ 4.354,27: 12%</li>
                              <li>De R$ 4.354,28 a R$ 8.475,55: 14%</li>
                            </ul>
                            <span className="font-bold text-slate-200 block mt-2">FGTS:</span> 8% do Salário Bruto
                          </div>
                          <div>
                            <span className="font-bold text-slate-200">IRRF:</span>
                            <ul className="list-disc pl-4 mt-1 space-y-0.5">
                              <li>Até R$ 2.428,80: Isento</li>
                              <li>De R$ 2.428,81 a R$ 2.826,65: 7,5%</li>
                              <li>De R$ 2.826,66 a R$ 3.751,05: 15%</li>
                              <li>De R$ 3.751,06 a R$ 4.664,68: 22,5%</li>
                              <li>Acima de R$ 4.664,68: 27,5%</li>
                              <li className="text-indigo-400">* Isenção total para rendimento bruto até R$ 5.000,00</li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setReciboStep(2)}
                    className="w-full sm:w-auto flex justify-center items-center px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-sm transition-colors cursor-pointer"
                  >
                    PRÓXIMA ETAPA <ArrowRight className="w-4 h-4 ml-2" />
                  </button>
                </div>
              </div>
            )}

            {/* ETAPA 2: FUNCIONÁRIO & RUBRICAS */}
            {reciboStep === 2 && (
              <div className="max-w-4xl mx-auto space-y-6">
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl space-y-4">
                  <h3 className="text-lg font-bold text-indigo-400">Dados do Funcionário</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Código</label>
                      <input
                        type="text"
                        value={dadosFuncionario.codigo}
                        onChange={(e) =>
                          setDadosFuncionario({
                            ...dadosFuncionario,
                            codigo: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Nome do Funcionário</label>
                      <input
                        type="text"
                        value={dadosFuncionario.nome}
                        onChange={(e) =>
                          setDadosFuncionario({
                            ...dadosFuncionario,
                            nome: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Função</label>
                      <input
                        type="text"
                        value={dadosFuncionario.funcao}
                        onChange={(e) =>
                          setDadosFuncionario({
                            ...dadosFuncionario,
                            funcao: e.target.value.toUpperCase(),
                          })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Salário Integral</label>
                      <CurrencyInput
                        value={dadosFuncionario.salarioBaseContratual || 0}
                        onChangeValue={(val) =>
                          setDadosFuncionario({ ...dadosFuncionario, salarioBaseContratual: val })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-300 mb-1">Dias Trabalhados</label>
                      <input
                        type="number"
                        placeholder="30"
                        value={dadosFuncionario.diasTrabalhados || ''}
                        onChange={(e) =>
                          setDadosFuncionario({
                            ...dadosFuncionario,
                            diasTrabalhados: parseInt(e.target.value, 10) || undefined,
                          })
                        }
                        className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                      />
                    </div>
                    {dadosEmpresa.calcularTributos && dadosEmpresa.calcularIRRF && (
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">Dependentes (IRRF)</label>
                        <input
                          type="number"
                          min={0}
                          value={dadosFuncionario.numeroDependentes || 0}
                          onChange={(e) =>
                            setDadosFuncionario({
                              ...dadosFuncionario,
                              numeroDependentes: Math.max(0, parseInt(e.target.value, 10) || 0),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700/50 rounded-lg p-2.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Calculadora de Horas Extras e DSR */}
                <CalculadoraHorasExtrasRecibo
                  salarioBaseContratual={dadosFuncionario.salarioBaseContratual}
                  rubricasAtuais={rubricas}
                  mesAnoReferencia={dadosEmpresa.mesAno}
                  onAdicionarRubricas={(novas) => setRubricas(novas)}
                  showToast={showToast}
                />

                {/* Rubricas Base */}
                <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl space-y-4">
                  <div className="flex justify-between items-center">
                    <h3 className="text-lg font-bold text-indigo-400">Rubricas (Proventos e Descontos)</h3>
                    <button
                      type="button"
                      onClick={() =>
                        setRubricas((prev) => [
                          ...prev,
                          {
                            codigo:
                              prev.length > 0
                                ? Math.max(2000, ...prev.map((r) => Number(r.codigo) || 0)) + 1
                                : 2001,
                            descricao: '',
                            referencia: '',
                            valor: 0,
                            tipo: 'provento',
                          },
                        ])
                      }
                      className="flex items-center text-xs font-bold px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-4 h-4 mr-1" /> ADICIONAR
                    </button>
                  </div>

                  <div className="space-y-3">
                    {rubricas.map((rubrica, index) => (
                      <div
                        key={index}
                        className="flex flex-col md:flex-row gap-3 md:gap-2 items-start md:items-center bg-slate-950 p-3 rounded-lg border border-slate-800"
                      >
                        <div className="w-full md:w-16">
                          <label className="block text-[11px] text-slate-400 mb-1">Cód</label>
                          <input
                            type="number"
                            value={rubrica.codigo}
                            onChange={(e) => {
                              const next = [...rubricas];
                              next[index] = { ...next[index], codigo: parseInt(e.target.value, 10) || 0 };
                              setRubricas(next);
                            }}
                            className="w-full bg-slate-900 border border-slate-700/60 rounded p-1.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="w-full md:flex-1">
                          <label className="block text-[11px] text-slate-400 mb-1">Descrição</label>
                          <input
                            type="text"
                            value={rubrica.descricao}
                            onChange={(e) => {
                              const next = [...rubricas];
                              next[index] = { ...next[index], descricao: e.target.value.toUpperCase() };
                              setRubricas(next);
                            }}
                            className="w-full bg-slate-900 border border-slate-700/60 rounded p-1.5 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="w-full md:w-24">
                          <label className="block text-[11px] text-slate-400 mb-1">Ref.</label>
                          <input
                            type="text"
                            value={rubrica.referencia}
                            onChange={(e) => {
                              const next = [...rubricas];
                              next[index] = { ...next[index], referencia: e.target.value.toUpperCase() };
                              setRubricas(next);
                            }}
                            className="w-full bg-slate-900 border border-slate-700/60 rounded p-1.5 text-sm text-slate-200 uppercase focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="w-full md:w-32">
                          <label className="block text-[11px] text-slate-400 mb-1">Valor (R$)</label>
                          <CurrencyInput
                            value={rubrica.valor}
                            onChangeValue={(val) => {
                              const next = [...rubricas];
                              next[index] = { ...next[index], valor: val };
                              setRubricas(next);
                            }}
                            className="w-full bg-slate-900 border border-slate-700/60 rounded p-1.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                        <div className="w-full md:w-28">
                          <label className="block text-[11px] text-slate-400 mb-1">Tipo</label>
                          <select
                            value={rubrica.tipo}
                            onChange={(e) => {
                              const next = [...rubricas];
                              next[index] = {
                                ...next[index],
                                tipo: e.target.value as 'provento' | 'desconto',
                              };
                              setRubricas(next);
                            }}
                            className="w-full bg-slate-900 border border-slate-700/60 rounded p-1.5 text-sm text-slate-200 focus:border-indigo-500 focus:outline-none"
                          >
                            <option value="provento">PROVENTO</option>
                            <option value="desconto">DESCONTO</option>
                          </select>
                        </div>
                        <div className="pt-0 md:pt-5 w-full flex justify-end md:w-auto">
                          <button
                            type="button"
                            onClick={() => {
                              if (rubricas.length > 1) {
                                setRubricas(rubricas.filter((_, i) => i !== index));
                              }
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                            title="Remover rubrica"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setReciboStep(1)}
                    className="w-full sm:w-auto flex justify-center items-center px-5 py-3 bg-slate-900 text-slate-300 border border-slate-700/60 rounded-lg font-bold text-sm hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 mr-2" /> VOLTAR
                  </button>
                  <button
                    type="button"
                    onClick={() => setReciboStep(3)}
                    className="w-full sm:w-auto flex justify-center items-center px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-sm transition-colors cursor-pointer"
                  >
                    VER PRÉVIA E EXPORTAR <ArrowRight className="w-4 h-4 ml-2" />
                  </button>
                </div>
              </div>
            )}

            {/* ETAPA 3: PRÉVIA & EXPORTAÇÃO */}
            {reciboStep === 3 && (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row justify-between items-center bg-slate-900 border border-slate-800 p-4 rounded-xl gap-4">
                  <button
                    type="button"
                    onClick={() => setReciboStep(2)}
                    className="w-full md:w-auto flex justify-center items-center px-4 py-2.5 bg-slate-950 text-slate-300 border border-slate-700/60 rounded-lg text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4 mr-2" /> EDITAR DADOS
                  </button>

                  <div className="text-center">
                    <div className="text-indigo-400 font-bold text-sm">PRÉVIA DO RECIBO DE PAGAMENTO</div>
                    <div className="text-[11px] text-slate-400 normal-case">
                      2 vias em folha A4 prontas para assinatura
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-center gap-2.5 w-full md:w-auto">
                    <button
                      type="button"
                      onClick={handleBaixarReciboPdf}
                      className="flex-1 md:flex-none flex items-center justify-center px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg font-bold text-xs transition-colors cursor-pointer"
                    >
                      {isExportingReciboPdf ? (
                        <>
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" /> GERANDO PDF...
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4 mr-2" /> BAIXAR PDF
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleImprimirRecibo}
                      className="flex-1 md:flex-none flex items-center justify-center px-4 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-lg font-bold text-xs transition-colors cursor-pointer"
                    >
                      <Printer className="w-4 h-4 mr-2" /> IMPRIMIR
                    </button>
                  </div>
                </div>

                {/* Área de Prévia / Impressão A4 (CSS inline autossuficiente preservado) */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-6">
                  <ScaledA4Preview baseWidth={760}>
                    <div
                      id="portal-recibo-print-area"
                      style={{
                        backgroundColor: '#ffffff',
                        padding: '16px',
                        borderRadius: '6px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '32px',
                        width: '760px',
                        margin: '0 auto',
                      }}
                    >
                      {mesesToRender.map((mes, idx) => (
                        <div
                          key={idx}
                          style={{
                            pageBreakAfter: idx < mesesToRender.length - 1 ? 'always' : 'auto',
                          }}
                        >
                          <LayoutRecibo
                            dadosEmpresa={{ ...dadosEmpresa, tipoRecibo: 'salario' }}
                            dadosFuncionario={dadosFuncionario}
                            todasRubricas={todasRubricas}
                            resultados={resultados}
                            mesAnoRef={mes}
                          />
                          <div
                            style={{
                              width: '100%',
                              borderTop: '1px dashed #999',
                              margin: '12px 0',
                              pageBreakInside: 'avoid',
                            }}
                          />
                          <LayoutRecibo
                            dadosEmpresa={{ ...dadosEmpresa, tipoRecibo: 'salario' }}
                            dadosFuncionario={dadosFuncionario}
                            todasRubricas={todasRubricas}
                            resultados={resultados}
                            mesAnoRef={mes}
                          />
                        </div>
                      ))}
                    </div>
                  </ScaledA4Preview>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer discreto */}
      <footer className="border-t border-slate-800/80 bg-slate-950 py-4 text-center text-xs text-slate-500">
        Simples Assessoria Contábil e Empresarial • Departamento Pessoal
      </footer>
    </div>
  );
}
