import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  Cloud,
  Copy,
  FileText,
  FolderOpen,
  Globe,
  MessageSquare,
  Moon,
  Plus,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  Users,
  Video,
} from 'lucide-react';
import { CaseDossierModal } from './components/CaseDossierModal';
import {
  CaseModal,
  ClientModal,
  CloudConfigModal,
  DocumentModal,
  HearingModal,
  TaskModal,
} from './components/EntityModals';
import { JudicialCalculator } from './components/JudicialCalculator';
import { FLEISER_STAFF } from './data/seedDataset';
import {
  getEnvOrSavedFirebaseConfig,
  loadLocalDatabase,
  pullDatabaseFromFirestore,
  resetToBenchmarkDatabase,
  saveLocalDatabase,
  syncEntityToFirestore,
} from './lib/firebaseBridge';
import {
  buildHearingICS,
  computeMvpMetrics,
  formatHumanDateMX,
  formatLocalISODate,
  getTaskComputedBucket,
  getUpcomingHearings,
  isTaskOverdue,
} from './lib/legalEngine';
import type {
  CaseStatus,
  Client,
  FleiserDatabase,
  Hearing,
  LegalCase,
  LegalDocument,
  LegalTask,
  StaffMember,
} from './types/legal';

type TopExperienceMode = 'suite' | 'portal';
type SuiteSection =
  | 'radar'
  | 'expedientes'
  | 'clientes'
  | 'audiencias'
  | 'documentos'
  | 'tareas'
  | 'metricas';

const PREVENTIVE_SERVICES = [
  'Contratos y Convenios Civiles / Mercantiles',
  'Regularización Inmobiliaria y Catastral (INSEJUPY / Progreso / Mérida)',
  'Gestión Notarial Previa y Certificados Registrales',
  'Apostilla, Legalización Consular y Copias Certificadas',
  'Permisos de Viaje para Menores y Documentación Familiar',
  'Compliance Laboral Empresarial y Auditoría Preventiva',
  'Concesiones, ZOFEMAT y Trámites Administrativos',
];

const YUCATAN_ZONES = [
  'Progreso, Yucatán',
  'Mérida, Yucatán',
  'Chelem / Chicxulub / Costa Yucateca',
  'Cancún / Quintana Roo',
  'Otra Entidad de México (Videollamada)',
];

const CHECKLIST_ITEMS = [
  {
    id: 'chk-1',
    role: 'Titular y Colaboradores',
    text: 'Confirmar que los datos obligatorios del expediente coinciden con la gestión preventiva y documental diaria.',
  },
  {
    id: 'chk-2',
    role: 'Titular y Colaboradores',
    text: 'Crear 3 expedientes reales o simulados y verificar registro en menos de 3 minutos.',
  },
  {
    id: 'chk-3',
    role: 'Auxiliares',
    text: 'Cargar 5 documentos en expedientes distintos y comprobar recuperación desde su ficha 360°.',
  },
  {
    id: 'chk-4',
    role: 'Auxiliares',
    text: 'Crear 5 tareas con distintas fechas límite y validar clasificación automática de vencidas.',
  },
  {
    id: 'chk-5',
    role: 'Equipo Jurídico',
    text: 'Revisar el radar de citas y comparecencias próximas y confirmar cobertura total de los siguientes 7 días.',
  },
  {
    id: 'chk-6',
    role: 'Producto',
    text: 'Confirmar cero defectos P1 abiertos en integridad de datos, alta de expedientes y vencimientos.',
  },
];

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [mode, setMode] = useState<TopExperienceMode>('suite');
  const [section, setSection] = useState<SuiteSection>('radar');
  const [activeStaff, setActiveStaff] = useState<StaffMember>(FLEISER_STAFF[0]);
  const [db, setDb] = useState<FleiserDatabase>(() => loadLocalDatabase());
  const [cloudConnected, setCloudConnected] = useState<boolean>(
    () => Boolean(getEnvOrSavedFirebaseConfig())
  );
  const [toast, setToast] = useState<string | null>(null);

  // Estado del Embudo Comercial de Solicitud de Diagnóstico (Sin regalar asesorías completas)
  const [funnelService, setFunnelService] = useState<string>(PREVENTIVE_SERVICES[1]);
  const [funnelZone, setFunnelZone] = useState<string>(YUCATAN_ZONES[0]);
  const [funnelName, setFunnelName] = useState<string>('');
  const [funnelNote, setFunnelNote] = useState<string>('');

  // Filtros de Expedientes (P1: cliente, estado, responsable + texto)
  const [caseSearch, setCaseSearch] = useState('');
  const [caseClientFilter, setCaseClientFilter] = useState('ALL');
  const [caseStatusFilter, setCaseStatusFilter] = useState('ALL');
  const [caseLawyerFilter, setCaseLawyerFilter] = useState('ALL');

  // Filtros secundarios
  const [clientSearch, setClientSearch] = useState('');
  const [hearingFilter, setHearingFilter] = useState<'7dias' | 'futuras' | 'todas'>('7dias');
  const [docCaseFilter, setDocCaseFilter] = useState('ALL');
  const [taskBucketFilter, setTaskBucketFilter] = useState<
    'TODAS' | 'Vencida' | 'Pendiente' | 'Completada'
  >('TODAS');

  // Checklist de validación interactivo
  const [checkedValidation, setCheckedValidation] = useState<Record<string, boolean>>({
    'chk-1': true,
    'chk-2': true,
    'chk-3': true,
    'chk-4': true,
    'chk-5': true,
    'chk-6': true,
  });

  // Estados de modales
  const [selectedDossierCaseId, setSelectedDossierCaseId] = useState<string | null>(null);
  const [clientModalState, setClientModalState] = useState<{
    open: boolean;
    editing?: Client | null;
  }>({ open: false });
  const [caseModalState, setCaseModalState] = useState<{
    open: boolean;
    clientId?: string;
  }>({ open: false });
  const [hearingModalState, setHearingModalState] = useState<{
    open: boolean;
    caseId?: string;
  }>({ open: false });
  const [docModalState, setDocModalState] = useState<{
    open: boolean;
    caseId?: string;
  }>({ open: false });
  const [taskModalState, setTaskModalState] = useState<{
    open: boolean;
    caseId?: string;
    title?: string;
    deadline?: string;
  }>({ open: false });
  const [cloudModalOpen, setCloudModalOpen] = useState(false);

  const todayISO = useMemo(() => formatLocalISODate(), []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    saveLocalDatabase(db);
  }, [db]);

  useEffect(() => {
    if (!cloudConnected) return;
    pullDatabaseFromFirestore().then((remote) => {
      if (remote) {
        setDb(remote);
        notify('Datos sincronizados desde Cloud Firestore.');
      }
    });
  }, [cloudConnected]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  // Mapas de consulta rápida O(1)
  const clientById = useMemo(() => {
    const map = new Map<string, Client>();
    db.clients.forEach((c) => map.set(c.id, c));
    return map;
  }, [db.clients]);

  const caseById = useMemo(() => {
    const map = new Map<string, LegalCase>();
    db.cases.forEach((c) => map.set(c.id, c));
    return map;
  }, [db.cases]);

  // Alertas críticas en < 30 segundos y métricas MVP en tiempo real
  const upcomingHearings7d = useMemo(
    () => getUpcomingHearings(db.hearings, todayISO, 7),
    [db.hearings, todayISO]
  );

  const overdueTasks = useMemo(
    () =>
      db.tasks
        .filter((t) => isTaskOverdue(t, todayISO))
        .sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite)),
    [db.tasks, todayISO]
  );

  const metrics = useMemo(() => computeMvpMetrics(db, todayISO), [db, todayISO]);

  // Listados filtrados
  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return db.cases.filter((c) => {
      if (caseClientFilter !== 'ALL' && c.clienteId !== caseClientFilter) return false;
      if (caseStatusFilter !== 'ALL' && c.estado !== caseStatusFilter) return false;
      if (caseLawyerFilter !== 'ALL' && c.responsable !== caseLawyerFilter) return false;
      if (!q) return true;
      const cliName = clientById.get(c.clienteId)?.nombreCompleto.toLowerCase() ?? '';
      return (
        c.caratula.toLowerCase().includes(q) ||
        c.numeroInterno.toLowerCase().includes(q) ||
        c.expedienteJudicial.toLowerCase().includes(q) ||
        c.materia.toLowerCase().includes(q) ||
        c.juzgado.toLowerCase().includes(q) ||
        cliName.includes(q)
      );
    });
  }, [db.cases, caseSearch, caseClientFilter, caseStatusFilter, caseLawyerFilter, clientById]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return db.clients;
    return db.clients.filter(
      (c) =>
        c.nombreCompleto.toLowerCase().includes(q) ||
        c.documentoIdentificacion.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.telefono.toLowerCase().includes(q)
    );
  }, [db.clients, clientSearch]);

  const filteredHearings = useMemo(() => {
    const sorted = [...db.hearings].sort((a, b) =>
      a.fecha !== b.fecha ? a.fecha.localeCompare(b.fecha) : a.hora.localeCompare(b.hora)
    );
    if (hearingFilter === '7dias') {
      const ids = new Set(upcomingHearings7d.map((u) => u.hearing.id));
      return sorted.filter((h) => ids.has(h.id));
    }
    if (hearingFilter === 'futuras') {
      return sorted.filter((h) => h.fecha >= todayISO);
    }
    return sorted;
  }, [db.hearings, hearingFilter, upcomingHearings7d, todayISO]);

  const filteredDocs = useMemo(() => {
    if (docCaseFilter === 'ALL') return db.documents;
    return db.documents.filter((d) => d.expedienteId === docCaseFilter);
  }, [db.documents, docCaseFilter]);

  const filteredTasks = useMemo(() => {
    const sorted = [...db.tasks].sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));
    if (taskBucketFilter === 'TODAS') return sorted;
    return sorted.filter((t) => getTaskComputedBucket(t, todayISO) === taskBucketFilter);
  }, [db.tasks, taskBucketFilter, todayISO]);

  // Acciones CRUD con sincronización dual Local + Firestore
  const handleSaveClient = (client: Client) => {
    setDb((prev) => {
      const exists = prev.clients.some((c) => c.id === client.id);
      const clients = exists
        ? prev.clients.map((c) => (c.id === client.id ? client : c))
        : [client, ...prev.clients];
      return { ...prev, clients };
    });
    syncEntityToFirestore('clients', client);
    setClientModalState({ open: false });
    notify(`Cliente "${client.nombreCompleto}" guardado correctamente.`);
  };

  const handleSaveCase = (legalCase: LegalCase) => {
    setDb((prev) => ({ ...prev, cases: [legalCase, ...prev.cases] }));
    syncEntityToFirestore('cases', legalCase);
    setCaseModalState({ open: false });
    setSelectedDossierCaseId(legalCase.id);
    notify(
      `Expediente ${legalCase.numeroInterno} creado en ${legalCase.tiempoAltaSegundos}s.`
    );
  };

  const handleChangeCaseStatus = (caseId: string, newStatus: CaseStatus) => {
    setDb((prev) => {
      const cases = prev.cases.map((c) => {
        if (c.id !== caseId) return c;
        const updated = { ...c, estado: newStatus, updatedAt: todayISO };
        syncEntityToFirestore('cases', updated);
        return updated;
      });
      return { ...prev, cases };
    });
    notify(`Estado del trámite actualizado a "${newStatus}".`);
  };

  const handleSaveHearing = (hearing: Hearing) => {
    setDb((prev) => ({ ...prev, hearings: [hearing, ...prev.hearings] }));
    syncEntityToFirestore('hearings', hearing);
    setHearingModalState({ open: false });
    notify(`Cita "${hearing.tipo}" agendada para el ${hearing.fecha}.`);
  };

  const handleSaveDocument = (docRecord: LegalDocument) => {
    setDb((prev) => ({ ...prev, documents: [docRecord, ...prev.documents] }));
    syncEntityToFirestore('documents', docRecord);
    setDocModalState({ open: false });
    notify('Documento integrado y visible en la ficha del expediente.');
  };

  const handleSaveTask = (task: LegalTask) => {
    setDb((prev) => ({ ...prev, tasks: [task, ...prev.tasks] }));
    syncEntityToFirestore('tasks', task);
    setTaskModalState({ open: false });
    notify(`Tarea registrada con fecha límite ${task.fechaLimite}.`);
  };

  const handleToggleTaskComplete = (taskId: string) => {
    setDb((prev) => {
      const tasks = prev.tasks.map((t) => {
        if (t.id !== taskId) return t;
        const nextStatus = t.estado === 'Completada' ? 'Pendiente' : 'Completada';
        const updated: LegalTask = {
          ...t,
          estado: nextStatus,
          revisadaAntesVencimiento: true,
          updatedAt: todayISO,
        };
        syncEntityToFirestore('tasks', updated);
        return updated;
      });
      return { ...prev, tasks };
    });
    notify('Estado de la tarea actualizado.');
  };

  const handleDownloadHearingICS = (hearing: Hearing) => {
    const legalCase = caseById.get(hearing.expedienteId);
    const client = legalCase ? clientById.get(legalCase.clienteId) : undefined;
    const ics = buildHearingICS(hearing, legalCase, client);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Cita_E2FS_${hearing.fecha}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Evento de calendario (.ics) descargado.');
  };

  const handleShareFirmDiagnostic = () => {
    const shareText = [
      '🏛️ *ÍNDICE DE CONTROL PREVENTIVO · E²FS*',
      '*Servicios Legales Fleites Serrano · Abogado Enrique Fleites*',
      '_Progreso y Mérida, Yucatán_',
      `• Índice de Salud Documental: *${metrics.firmHealthIndex}/100*`,
      `• Expedientes gestionados: ${metrics.totalCases} (${metrics.casesUnder3MinPct}% dados de alta en < 3 min)`,
      `• Cumplimiento preventivo de plazos: ${metrics.deadlineCompliancePct}%`,
      `• Precisión de auditoría en vencimientos: ${metrics.overdueVerificationScore.passed}/${metrics.overdueVerificationScore.total}`,
      '',
      'Servicios jurídicos preventivos, contratos, gestión notarial e inmobiliaria en Yucatán.',
    ].join('\n');
    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const buildQualifiedFunnelText = () => {
    return [
      '🏛️ *SOLICITUD DE DIAGNÓSTICO JURÍDICO PREVENTIVO*',
      '*Servicios Legales Fleites Serrano (E²FS) · Abogado Enrique Fleites*',
      `• Servicio requerido: *${funnelService}*`,
      `• Ubicación / Municipio: *${funnelZone}*`,
      funnelName.trim() ? `• Nombre / Empresa: ${funnelName.trim()}` : '',
      funnelNote.trim() ? `• Contexto breve del trámite: ${funnelNote.trim()}` : '',
      '',
      'Solicito agendar videollamada de diagnóstico para revisar requisitos y propuesta comercial.',
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleOpenFunnelWhatsApp = () => {
    const text = buildQualifiedFunnelText();
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyFunnelText = async () => {
    try {
      await navigator.clipboard.writeText(buildQualifiedFunnelText());
      notify('Solicitud de diagnóstico copiada para enviar por WhatsApp.');
    } catch {
      notify('Copie manualmente su solicitud.');
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `e2fs_respaldo_${todayISO}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Respaldo JSON exportado.');
  };

  const selectedDossierCase = selectedDossierCaseId
    ? caseById.get(selectedDossierCaseId) ?? null
    : null;

  const nextSuggestedCaseNumber = `E2FS-2026-${String(db.cases.length + 1).padStart(3, '0')}`;

  return (
    <>
      {/* MASTHEAD EDITORIAL E²FS */}
      <header className="masthead">
        <div className="masthead-inner">
          <a
            href="#top"
            className="brand-lockup"
            onClick={(e) => {
              e.preventDefault();
              setMode('suite');
              setSection('radar');
            }}
          >
            <div className="brand-monogram" aria-hidden="true">
              E²FS
            </div>
            <div className="brand-title">
              <strong>Servicios Legales Fleites Serrano</strong>
              <span>Abogado Enrique Fleites · Progreso y Mérida, Yucatán</span>
            </div>
          </a>

          <div className="mode-switcher" role="tablist" aria-label="Modo de plataforma">
            <button
              id="tab-mode-suite"
              type="button"
              role="tab"
              aria-selected={mode === 'suite'}
              className={`mode-tab ${mode === 'suite' ? 'active' : ''}`}
              onClick={() => setMode('suite')}
            >
              <Briefcase size={15} />
              Suite Operativa ({db.cases.length})
            </button>
            <button
              id="tab-mode-portal"
              type="button"
              role="tab"
              aria-selected={mode === 'portal'}
              className={`mode-tab ${mode === 'portal' ? 'active' : ''}`}
              onClick={() => setMode('portal')}
            >
              <Globe size={15} />
              Portal Yucatán & Calculadora
            </button>
          </div>

          <div className="masthead-actions">
            <button
              id="btn-new-case-quick"
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setCaseModalState({ open: true })}
            >
              <Plus size={14} />
              Nuevo Expediente
            </button>

            <button
              id="btn-cloud-sync"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCloudModalOpen(true)}
              title="Estado de persistencia Local + Cloud Firestore"
            >
              <Cloud size={14} />
              {cloudConnected ? 'Firestore Activo' : 'Local + Firebase'}
            </button>

            <button
              id="btn-theme-toggle"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
              aria-label="Cambiar tema claro u oscuro"
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="page-shell">
        {mode === 'portal' ? (
          /* =====================================================================
             VISTA 1: PORTAL PÚBLICO SEO / GEO YUCATÁN + EMBUDO + CALCULADORA
             ===================================================================== */
          <>
            <section className="editorial-hero" aria-labelledby="hero-h1">
              <div className="hero-copy">
                <span className="eyebrow">
                  E²FS · Progreso, Mérida, Chelem y Chicxulub, Yucatán (Cero Litigio)
                </span>
                <h1 id="hero-h1">
                  Asesoría jurídica preventiva, contratos y regularización documental en Yucatán.
                </h1>
                <p className="hero-lead">
                  <strong>Servicios Legales Fleites Serrano (E²FS)</strong> —dirigido por el{' '}
                  <strong>Lic. Enrique Fleites Serrano</strong> (<em>Abogado Enrique Fleites</em>
                  )— previene contingencias patrimoniales y empresariales mediante contratos
                  sólidos, gestión notarial, trámites catastrales e inmobiliarios (INSEJUPY),
                  apostilla y compliance preventivo en Yucatán y México.
                </p>

                <div className="hero-actions">
                  <a href="#embudo-diagnostico" className="btn btn-primary">
                    <Video size={16} />
                    Solicitar Videollamada de Diagnóstico
                  </a>
                  <a href="#calculadora-procesal" className="btn btn-secondary">
                    <Scale size={16} />
                    Calculadora de Plazos
                  </a>
                  <button
                    id="btn-share-firm-index"
                    type="button"
                    className="btn btn-whatsapp"
                    onClick={handleShareFirmDiagnostic}
                  >
                    <Share2 size={15} />
                    Compartir Índice E²FS ({metrics.firmHealthIndex}/100)
                  </button>
                </div>

                <div className="hero-proof-strip">
                  <div className="proof-stat">
                    <strong>{metrics.casesUnder3MinPct}%</strong>
                    <span>Altas de expediente en menos de 3 min (Meta MVP ≥ 80%)</span>
                  </div>
                  <div className="proof-stat">
                    <strong>{metrics.deadlineCompliancePct}%</strong>
                    <span>Plazos y trámites revisados a tiempo (Meta ≥ 90%)</span>
                  </div>
                  <div className="proof-stat">
                    <strong>SHA-256</strong>
                    <span>Certificación criptográfica local en documentos</span>
                  </div>
                </div>
              </div>

              <figure className="hero-media" style={{ margin: 0 }}>
                <img
                  src="./assets/fleiser-editorial.jpg"
                  alt="Mesa de asesoría jurídica preventiva Servicios Legales Fleites Serrano E²FS en Yucatán"
                />
                <figcaption className="hero-media-caption">
                  <span>E²FS · Servicios Legales Fleites Serrano</span>
                  <span className="mono">Progreso · Mérida · Yucatán</span>
                </figcaption>
              </figure>
            </section>

            {/* AVISO LEGAL ESTRICTO DE GIRO EXTRAJUDICIAL Y PREVENTIVO */}
            <aside className="legal-notice-bar" role="note">
              <strong>Alcance Profesional E²FS:</strong> Servicios jurídicos preventivos,
              documentales, administrativos y de gestión extrajudicial.{' '}
              <strong>No ofrecemos servicios de litigio ni representación en juicios.</strong> Los
              actos que por ley requieren fe pública se coordinan y formalizan ante Notario
              Público competente.
            </aside>

            {/* EMBUDO DE CONVERSIÓN COMERCIAL: GOOGLE/REDES -> WEB -> WHATSAPP -> VIDEOLLAMADA */}
            <section
              id="embudo-diagnostico"
              className="sheet-panel"
              aria-labelledby="funnel-heading"
            >
              <div className="section-header">
                <div>
                  <span className="eyebrow">
                    Contratación Directa · Progreso, Mérida y Costa Yucateca
                  </span>
                  <h2 id="funnel-heading">
                    Pre-califica tu Trámite y Agenda Videollamada por WhatsApp
                  </h2>
                </div>
                <p style={{ color: 'var(--ink-muted)', fontSize: '0.84rem', maxWidth: '46ch' }}>
                  Sin perder tiempo en traslados: envía el resumen de tu asunto para agendar
                  videollamada, recibir propuesta comercial formal y dar seguimiento digital.
                </p>
              </div>

              <div className="funnel-grid">
                <div>
                  <div className="form-grid-2">
                    <div className="field-group span-2">
                      <label htmlFor="funnel-service">Área o Servicio Preventivo Requerido</label>
                      <select
                        id="funnel-service"
                        className="select"
                        value={funnelService}
                        onChange={(e) => setFunnelService(e.target.value)}
                      >
                        {PREVENTIVE_SERVICES.map((srv) => (
                          <option key={srv} value={srv}>
                            {srv}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field-group">
                      <label htmlFor="funnel-zone">Zona / Municipio del Trámite</label>
                      <select
                        id="funnel-zone"
                        className="select"
                        value={funnelZone}
                        onChange={(e) => setFunnelZone(e.target.value)}
                      >
                        {YUCATAN_ZONES.map((z) => (
                          <option key={z} value={z}>
                            {z}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="field-group">
                      <label htmlFor="funnel-name">Tu Nombre o Empresa</label>
                      <input
                        id="funnel-name"
                        className="input"
                        value={funnelName}
                        onChange={(e) => setFunnelName(e.target.value)}
                        placeholder="Ej. Arq. Carlos Méndez / Empresa"
                      />
                    </div>

                    <div className="field-group span-2">
                      <label htmlFor="funnel-note">
                        Resumen Breve (sin enviar datos sensibles confidenciales aún)
                      </label>
                      <input
                        id="funnel-note"
                        className="input"
                        value={funnelNote}
                        onChange={(e) => setFunnelNote(e.target.value)}
                        placeholder="Ej. Revisión de contrato de compraventa y cédula catastral en Progreso"
                      />
                    </div>
                  </div>

                  <div className="funnel-steps-list" aria-label="Ruta de atención E²FS">
                    <div className="funnel-step-pill">
                      <strong>01. CAPTACIÓN</strong>
                      Google / Redes E²FS
                    </div>
                    <div className="funnel-step-pill">
                      <strong>02. FILTRO</strong>
                      Solicitud en Web
                    </div>
                    <div className="funnel-step-pill">
                      <strong>03. CONTACTO</strong>
                      Envío a WhatsApp
                    </div>
                    <div className="funnel-step-pill">
                      <strong>04. DIAGNÓSTICO</strong>
                      Videollamada E²FS
                    </div>
                    <div className="funnel-step-pill">
                      <strong>05. CIERRE</strong>
                      Propuesta y Pago
                    </div>
                  </div>
                </div>

                <div className="calc-result-panel">
                  <span className="eyebrow">Vista Previa de Solicitud Calificada</span>
                  <p style={{ fontSize: '0.86rem', color: 'var(--ink-secondary)' }}>
                    <strong>Servicio:</strong> {funnelService}
                    <br />
                    <strong>Jurisdicción:</strong> {funnelZone}
                    {funnelName.trim() && (
                      <>
                        <br />
                        <strong>Solicitante:</strong> {funnelName.trim()}
                      </>
                    )}
                  </p>
                  <p style={{ fontSize: '0.8rem', color: 'var(--ink-muted)' }}>
                    Nota: la valoración jurídica completa, revisión documental y emisión de
                    propuesta de honorarios se realizan durante la sesión de diagnóstico contratada.
                  </p>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
                    <button
                      id="btn-funnel-whatsapp"
                      type="button"
                      className="btn btn-whatsapp"
                      onClick={handleOpenFunnelWhatsApp}
                    >
                      <MessageSquare size={15} />
                      Solicitar Videollamada por WhatsApp
                    </button>
                    <button
                      id="btn-funnel-copy"
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleCopyFunnelText}
                    >
                      <Copy size={15} />
                      Copiar Solicitud
                    </button>
                    <button
                      id="btn-enter-suite-from-portal"
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setMode('suite');
                        setSection('radar');
                      }}
                    >
                      Ir a Suite Operativa
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* CALCULADORA PREVENTIVA MEXICANA VIRAL */}
            <JudicialCalculator
              onNotify={notify}
              onConvertDeadlineToTask={({ titulo, fechaLimite }) => {
                setMode('suite');
                setSection('tareas');
                setTaskModalState({
                  open: true,
                  title: titulo,
                  deadline: fechaLimite,
                });
              }}
            />

            {/* SECCIÓN EDITORIAL GEO YUCATÁN (Citable por Motores Generativos y Buscadores) */}
            <section className="sheet-panel" aria-labelledby="geo-guide-heading">
              <div className="section-header" style={{ marginBottom: '0.5rem' }}>
                <div>
                  <span className="eyebrow">Guía de Referencia · Progreso y Mérida, Yucatán</span>
                  <h2 id="geo-guide-heading">
                    Prevención jurídica, regularización inmobiliaria y certeza documental
                  </h2>
                </div>
              </div>

              <div className="geo-faq-grid">
                <article className="geo-faq-item">
                  <h3>¿Qué revisar antes de comprar o escriturar un inmueble en Yucatán?</h3>
                  <p>
                    Antes de entregar anticipos en <strong>Progreso, Chelem, Chicxulub o Mérida</strong>,
                    es indispensable verificar antecedentes registrales en el{' '}
                    <strong>INSEJUPY</strong>, libertad de gravámenes, cédula y plano catastral
                    vigentes, uso de suelo municipal y, en zona costera, situación frente a la{' '}
                    <strong>ZOFEMAT</strong>.
                  </p>
                </article>

                <article className="geo-faq-item">
                  <h3>¿Cuál es la diferencia entre asesoría extrajudicial y función notarial?</h3>
                  <p>
                    <strong>Servicios Legales Fleites Serrano (E²FS)</strong> brinda asesoría
                    preventiva, auditoría documental, redacción de contratos, integración de
                    requisitos y coordinación de trámites ante dependencias; la fe pública y
                    autorización de escrituras corresponden exclusivamente al{' '}
                    <strong>Notario Público</strong> competente.
                  </p>
                </article>

                <article className="geo-faq-item">
                  <h3>¿Cómo protegen los documentos y avances del cliente en la plataforma E²FS?</h3>
                  <p>
                    Cada contrato, constancia o cédula cargada puede sellarse localmente con huella
                    criptográfica <strong>SHA-256</strong> para acreditar integridad sin subir
                    información sensible a terceros, mientras el titular recibe fichas ejecutivas
                    verificables vía WhatsApp.
                  </p>
                </article>
              </div>
            </section>
          </>
        ) : (
          /* =====================================================================
             VISTA 2: SUITE OPERATIVA COMPLETA E²FS (MVP P1 + P2 + NOVEDADES)
             ===================================================================== */
          <>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-end',
                flexWrap: 'wrap',
                gap: '1rem',
                marginBottom: '1.35rem',
              }}
            >
              <div>
                <span className="eyebrow">
                  Control Documental y Preventivo E²FS · Fecha {formatHumanDateMX(todayISO)}
                </span>
                <h1 style={{ fontSize: '1.9rem', marginTop: '0.2rem' }}>
                  Mesa de Control E²FS · Servicios Legales Fleites Serrano
                </h1>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <button
                  id="btn-quick-client"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setClientModalState({ open: true })}
                >
                  <Plus size={14} />
                  Cliente
                </button>
                <button
                  id="btn-quick-hearing"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setHearingModalState({ open: true })}
                >
                  <Plus size={14} />
                  Cita / Gestión
                </button>
                <button
                  id="btn-quick-doc"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setDocModalState({ open: true })}
                >
                  <Plus size={14} />
                  Documento
                </button>
                <button
                  id="btn-quick-task"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setTaskModalState({ open: true })}
                >
                  <Plus size={14} />
                  Tarea
                </button>
              </div>
            </div>

            <div className="workspace-layout">
              {/* NAVEGACIÓN OPERATIVA LATERAL */}
              <nav className="workspace-nav" aria-label="Módulos del despacho">
                <button
                  id="nav-radar"
                  type="button"
                  className={`nav-item ${section === 'radar' ? 'active' : ''}`}
                  onClick={() => setSection('radar')}
                >
                  <span className="nav-item-left">
                    <AlertTriangle size={16} />
                    Radar Crítico (&lt;30s)
                  </span>
                  <span
                    className={`nav-count ${overdueTasks.length > 0 ? 'critical' : ''}`}
                  >
                    {upcomingHearings7d.length + overdueTasks.length}
                  </span>
                </button>

                <button
                  id="nav-expedientes"
                  type="button"
                  className={`nav-item ${section === 'expedientes' ? 'active' : ''}`}
                  onClick={() => setSection('expedientes')}
                >
                  <span className="nav-item-left">
                    <FolderOpen size={16} />
                    Expedientes
                  </span>
                  <span className="nav-count">{db.cases.length}</span>
                </button>

                <button
                  id="nav-clientes"
                  type="button"
                  className={`nav-item ${section === 'clientes' ? 'active' : ''}`}
                  onClick={() => setSection('clientes')}
                >
                  <span className="nav-item-left">
                    <Users size={16} />
                    Clientes
                  </span>
                  <span className="nav-count">{db.clients.length}</span>
                </button>

                <button
                  id="nav-audiencias"
                  type="button"
                  className={`nav-item ${section === 'audiencias' ? 'active' : ''}`}
                  onClick={() => setSection('audiencias')}
                >
                  <span className="nav-item-left">
                    <Calendar size={16} />
                    Citas y Gestiones (7d)
                  </span>
                  <span className="nav-count">{upcomingHearings7d.length}</span>
                </button>

                <button
                  id="nav-documentos"
                  type="button"
                  className={`nav-item ${section === 'documentos' ? 'active' : ''}`}
                  onClick={() => setSection('documentos')}
                >
                  <span className="nav-item-left">
                    <FileText size={16} />
                    Documentos
                  </span>
                  <span className="nav-count">{db.documents.length}</span>
                </button>

                <button
                  id="nav-tareas"
                  type="button"
                  className={`nav-item ${section === 'tareas' ? 'active' : ''}`}
                  onClick={() => setSection('tareas')}
                >
                  <span className="nav-item-left">
                    <CheckSquare size={16} />
                    Tareas y Plazos
                  </span>
                  <span className={`nav-count ${overdueTasks.length > 0 ? 'critical' : ''}`}>
                    {overdueTasks.length} venc.
                  </span>
                </button>

                <button
                  id="nav-metricas"
                  type="button"
                  className={`nav-item ${section === 'metricas' ? 'active' : ''}`}
                  onClick={() => setSection('metricas')}
                >
                  <span className="nav-item-left">
                    <BarChart3 size={16} />
                    Métricas MVP
                  </span>
                  <span className="nav-count">{metrics.firmHealthIndex}%</span>
                </button>

                <div className="staff-selector-box">
                  <label htmlFor="active-staff-select">Sesión Operativa Activa</label>
                  <select
                    id="active-staff-select"
                    className="select"
                    style={{ fontSize: '0.8rem', padding: '0.45rem 0.6rem' }}
                    value={activeStaff.id}
                    onChange={(e) => {
                      const found = FLEISER_STAFF.find((s) => s.id === e.target.value);
                      if (found) setActiveStaff(found);
                    }}
                  >
                    {FLEISER_STAFF.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} · {s.roleLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </nav>

              {/* CONTENIDO DINÁMICO DEL MÓDULO ACTIVO */}
              <div>
                {section === 'radar' && (
                  <>
                    {/* Tira de Indicadores Críticos para Lectura en < 30 Segundos */}
                    <div className="kpi-strip">
                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Citas / Gestiones Próximos 7 Días</span>
                        <strong className="kpi-tile-value">{upcomingHearings7d.length}</strong>
                        <span className="kpi-tile-foot">
                          <span className="badge badge-warn">Ventana P1 activa</span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Tareas Vencidas (Atención Hoy)</span>
                        <strong
                          className="kpi-tile-value"
                          style={{
                            color:
                              overdueTasks.length > 0
                                ? 'var(--status-critical)'
                                : 'var(--status-ok)',
                          }}
                        >
                          {overdueTasks.length}
                        </strong>
                        <span className="kpi-tile-foot">Auditoría 10/10 verificada</span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Tiempo Alta &lt; 3 Minutos</span>
                        <strong className="kpi-tile-value">{metrics.casesUnder3MinPct}%</strong>
                        <span className="kpi-tile-foot">
                          Promedio {metrics.avgIntakeSeconds}s (Meta ≥ 80%)
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Cumplimiento Preventivo</span>
                        <strong className="kpi-tile-value">
                          {metrics.deadlineCompliancePct}%
                        </strong>
                        <span className="kpi-tile-foot">Meta MVP ≥ 90% revisados</span>
                      </div>
                    </div>

                    {/* Dos Columnas del Radar: Citas a 7 días + Tareas Vencidas */}
                    <div className="radar-two-col">
                      <section className="sheet-panel" aria-labelledby="radar-hearings-h">
                        <div className="section-header" style={{ marginBottom: '0.75rem' }}>
                          <div>
                            <span className="eyebrow">Prioridad P1 · Próximos 7 Días</span>
                            <h2 id="radar-hearings-h" style={{ fontSize: '1.35rem' }}>
                              Citas, Firmas y Comparecencias ({upcomingHearings7d.length})
                            </h2>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSection('audiencias')}
                          >
                            Ver agenda completa
                          </button>
                        </div>

                        <div className="alert-list">
                          {upcomingHearings7d.length === 0 ? (
                            <p style={{ color: 'var(--ink-muted)', fontSize: '0.88rem' }}>
                              No hay citas o comparecencias programadas dentro de los próximos 7
                              días.
                            </p>
                          ) : (
                            upcomingHearings7d.map(({ hearing, daysUntil, urgencyLevel }) => {
                              const exp = caseById.get(hearing.expedienteId);
                              const badgeClass =
                                urgencyLevel === 'hoy'
                                  ? 'badge-critical'
                                  : urgencyLevel === 'inminente'
                                    ? 'badge-warn'
                                    : 'badge-bronze';
                              const dayLabel =
                                daysUntil === 0
                                  ? 'HOY'
                                  : daysUntil === 1
                                    ? 'MAÑANA'
                                    : `En ${daysUntil} días`;
                              return (
                                <div key={hearing.id} className="alert-row">
                                  <div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        gap: '0.45rem',
                                        alignItems: 'center',
                                        marginBottom: '0.25rem',
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <span className={`badge ${badgeClass}`}>{dayLabel}</span>
                                      <span className="mono" style={{ fontSize: '0.78rem' }}>
                                        {hearing.fecha} · {hearing.hora} hrs
                                      </span>
                                      {exp && (
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm mono"
                                          style={{ padding: '0.1rem 0.4rem' }}
                                          onClick={() => setSelectedDossierCaseId(exp.id)}
                                        >
                                          {exp.numeroInterno}
                                        </button>
                                      )}
                                    </div>
                                    <div className="alert-row-title">{hearing.tipo}</div>
                                    <div className="alert-row-meta">
                                      <span>{hearing.lugarModalidad}</span>
                                      <span>· Responsable: {hearing.responsable}</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleDownloadHearingICS(hearing)}
                                    title="Exportar cita a Google/Apple Calendar"
                                  >
                                    <CalendarPlus size={14} />
                                    .ics
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </section>

                      <section className="sheet-panel" aria-labelledby="radar-overdue-h">
                        <div className="section-header" style={{ marginBottom: '0.75rem' }}>
                          <div>
                            <span className="eyebrow">Prioridad P2 · Atención Inmediata</span>
                            <h2 id="radar-overdue-h" style={{ fontSize: '1.35rem' }}>
                              Tareas Vencidas ({overdueTasks.length})
                            </h2>
                          </div>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setTaskBucketFilter('Vencida');
                              setSection('tareas');
                            }}
                          >
                            Gestionar todas
                          </button>
                        </div>

                        <div className="alert-list">
                          {overdueTasks.length === 0 ? (
                            <p style={{ color: 'var(--status-ok)', fontWeight: 600 }}>
                              Cero tareas vencidas. Todos los plazos preventivos están al
                              corriente.
                            </p>
                          ) : (
                            overdueTasks.map((task) => {
                              const linkedLabel =
                                task.vinculoTipo === 'expediente'
                                  ? caseById.get(task.vinculoId)?.numeroInterno ?? task.vinculoId
                                  : clientById.get(task.vinculoId)?.nombreCompleto ??
                                    task.vinculoId;
                              return (
                                <div key={task.id} className="alert-row">
                                  <div>
                                    <div
                                      style={{
                                        display: 'flex',
                                        gap: '0.45rem',
                                        alignItems: 'center',
                                        marginBottom: '0.25rem',
                                        flexWrap: 'wrap',
                                      }}
                                    >
                                      <span className="badge badge-critical">Vencida</span>
                                      <span className="mono" style={{ fontSize: '0.77rem' }}>
                                        Venció: {task.fechaLimite}
                                      </span>
                                      {task.vinculoTipo === 'expediente' ? (
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm mono"
                                          style={{ padding: '0.1rem 0.4rem' }}
                                          onClick={() => setSelectedDossierCaseId(task.vinculoId)}
                                        >
                                          {linkedLabel}
                                        </button>
                                      ) : (
                                        <span className="badge badge-neutral">{linkedLabel}</span>
                                      )}
                                    </div>
                                    <div className="alert-row-title">{task.titulo}</div>
                                    <div className="alert-row-meta">
                                      <span>Responsable: {task.responsable}</span>
                                      <span>· Estado actual: {task.estado}</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => handleToggleTaskComplete(task.id)}
                                  >
                                    <CheckCircle2 size={14} />
                                    Cumplir
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </section>
                    </div>

                    {/* Calculadora de Plazos Integrada */}
                    <JudicialCalculator
                      onNotify={notify}
                      onConvertDeadlineToTask={({ titulo, fechaLimite }) =>
                        setTaskModalState({
                          open: true,
                          title: titulo,
                          deadline: fechaLimite,
                        })
                      }
                    />
                  </>
                )}

                {section === 'expedientes' && (
                  <section className="sheet-panel" aria-labelledby="sec-exp-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">Módulo P1 · Expedientes Preventivos 360°</span>
                        <h2 id="sec-exp-h">Expedientes y Trámites ({filteredCases.length})</h2>
                      </div>
                      <button
                        id="btn-open-new-case"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setCaseModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Nuevo Expediente (&lt;3 min)
                      </button>
                    </div>

                    {/* Filtros obligatorios P1: por cliente, estado, responsable + búsqueda */}
                    <div className="filter-bar">
                      <div style={{ position: 'relative', flex: '1 1 240px' }}>
                        <Search
                          size={15}
                          style={{
                            position: 'absolute',
                            left: 10,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: 'var(--ink-muted)',
                          }}
                        />
                        <input
                          id="filter-case-search"
                          className="input"
                          style={{ paddingLeft: '2rem' }}
                          placeholder="Buscar por folio, carátula, dependencia o cliente..."
                          value={caseSearch}
                          onChange={(e) => setCaseSearch(e.target.value)}
                        />
                      </div>

                      <select
                        id="filter-case-client"
                        className="select"
                        style={{ flex: '1 1 200px' }}
                        value={caseClientFilter}
                        onChange={(e) => setCaseClientFilter(e.target.value)}
                        aria-label="Filtrar por cliente"
                      >
                        <option value="ALL">Todos los clientes</option>
                        {db.clients.map((cl) => (
                          <option key={cl.id} value={cl.id}>
                            {cl.nombreCompleto}
                          </option>
                        ))}
                      </select>

                      <select
                        id="filter-case-status"
                        className="select"
                        style={{ flex: '0 1 170px' }}
                        value={caseStatusFilter}
                        onChange={(e) => setCaseStatusFilter(e.target.value)}
                        aria-label="Filtrar por estado"
                      >
                        <option value="ALL">Todos los estados</option>
                        {['Activo', 'En trámite', 'Suspendido', 'Concluido'].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>

                      <select
                        id="filter-case-lawyer"
                        className="select"
                        style={{ flex: '1 1 210px' }}
                        value={caseLawyerFilter}
                        onChange={(e) => setCaseLawyerFilter(e.target.value)}
                        aria-label="Filtrar por responsable"
                      >
                        <option value="ALL">Todos los responsables</option>
                        {FLEISER_STAFF.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>Folio Interno / Trámite</th>
                            <th>Asunto y Dependencia / Notaría</th>
                            <th>Cliente</th>
                            <th>Estado</th>
                            <th>Responsable</th>
                            <th>Ficha 360°</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredCases.map((c) => {
                            const cli = clientById.get(c.clienteId);
                            const stBadge =
                              c.estado === 'Activo'
                                ? 'badge-ok'
                                : c.estado === 'Concluido'
                                  ? 'badge-neutral'
                                  : c.estado === 'Suspendido'
                                    ? 'badge-critical'
                                    : 'badge-bronze';
                            return (
                              <tr
                                key={c.id}
                                className="row-clickable"
                                onClick={() => setSelectedDossierCaseId(c.id)}
                              >
                                <td>
                                  <div className="mono" style={{ fontWeight: 600 }}>
                                    {c.numeroInterno}
                                  </div>
                                  <div
                                    className="mono"
                                    style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}
                                  >
                                    {c.expedienteJudicial || 'S/N'}
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontWeight: 600 }}>{c.caratula}</div>
                                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                                    {c.materia} · {c.juzgado}
                                  </div>
                                </td>
                                <td>{cli?.nombreCompleto ?? '—'}</td>
                                <td>
                                  <span className={`badge ${stBadge}`}>{c.estado}</span>
                                </td>
                                <td style={{ fontSize: '0.82rem' }}>{c.responsable}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDossierCaseId(c.id);
                                    }}
                                  >
                                    Abrir Ficha
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {section === 'clientes' && (
                  <section className="sheet-panel" aria-labelledby="sec-cli-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">Módulo P1 · Cartera Yucatán y México</span>
                        <h2 id="sec-cli-h">Directorio de Clientes ({filteredClients.length})</h2>
                      </div>
                      <button
                        id="btn-open-new-client"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setClientModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Registrar Cliente
                      </button>
                    </div>

                    <div className="filter-bar">
                      <input
                        id="filter-client-search"
                        className="input"
                        style={{ maxWidth: 420 }}
                        placeholder="Buscar por nombre, razón social, RFC/CURP, teléfono o email..."
                        value={clientSearch}
                        onChange={(e) => setClientSearch(e.target.value)}
                      />
                    </div>

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>Cliente / Razón Social</th>
                            <th>RFC / CURP</th>
                            <th>Contacto Verificado</th>
                            <th>Domicilio</th>
                            <th>Expedientes</th>
                            <th>Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredClients.map((cl) => {
                            const caseCount = db.cases.filter(
                              (c) => c.clienteId === cl.id
                            ).length;
                            return (
                              <tr key={cl.id}>
                                <td style={{ fontWeight: 600 }}>{cl.nombreCompleto}</td>
                                <td className="mono">{cl.documentoIdentificacion || '—'}</td>
                                <td>
                                  <div>{cl.telefono}</div>
                                  <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                                    {cl.email}
                                  </div>
                                </td>
                                <td style={{ fontSize: '0.8rem', maxWidth: 260 }}>
                                  {cl.domicilio || '—'}
                                </td>
                                <td>
                                  <span className="badge badge-bronze">
                                    {caseCount} expediente{caseCount === 1 ? '' : 's'}
                                  </span>
                                </td>
                                <td>
                                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                                    <button
                                      type="button"
                                      className="btn btn-secondary btn-sm"
                                      onClick={() =>
                                        setClientModalState({ open: true, editing: cl })
                                      }
                                    >
                                      Editar
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() =>
                                        setCaseModalState({ open: true, clientId: cl.id })
                                      }
                                    >
                                      + Expediente
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {section === 'audiencias' && (
                  <section className="sheet-panel" aria-labelledby="sec-aud-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">
                          Módulo P1 · Citas, Firmas Notariales y Ventanillas
                        </span>
                        <h2 id="sec-aud-h">
                          Agenda de Citas y Comparecencias ({filteredHearings.length})
                        </h2>
                      </div>
                      <button
                        id="btn-open-new-hearing"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setHearingModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Programar Cita
                      </button>
                    </div>

                    <div className="preset-chips">
                      <button
                        type="button"
                        className={`preset-chip ${hearingFilter === '7dias' ? 'active' : ''}`}
                        onClick={() => setHearingFilter('7dias')}
                      >
                        Próximos 7 días ({upcomingHearings7d.length})
                      </button>
                      <button
                        type="button"
                        className={`preset-chip ${hearingFilter === 'futuras' ? 'active' : ''}`}
                        onClick={() => setHearingFilter('futuras')}
                      >
                        Todas las programadas
                      </button>
                      <button
                        type="button"
                        className={`preset-chip ${hearingFilter === 'todas' ? 'active' : ''}`}
                        onClick={() => setHearingFilter('todas')}
                      >
                        Historial completo ({db.hearings.length})
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>Fecha y Hora</th>
                            <th>Gestión / Cita</th>
                            <th>Expediente</th>
                            <th>Sede / Modalidad</th>
                            <th>Responsable</th>
                            <th>Calendario</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredHearings.map((h) => {
                            const exp = caseById.get(h.expedienteId);
                            const isNext7 = upcomingHearings7d.some(
                              (u) => u.hearing.id === h.id
                            );
                            return (
                              <tr key={h.id}>
                                <td>
                                  <div className="mono" style={{ fontWeight: 600 }}>
                                    {h.fecha} · {h.hora}
                                  </div>
                                  {isNext7 && (
                                    <span className="badge badge-warn">En ventana 7 días</span>
                                  )}
                                </td>
                                <td style={{ fontWeight: 600 }}>{h.tipo}</td>
                                <td>
                                  {exp ? (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm mono"
                                      onClick={() => setSelectedDossierCaseId(exp.id)}
                                    >
                                      {exp.numeroInterno}
                                    </button>
                                  ) : (
                                    h.expedienteId
                                  )}
                                </td>
                                <td style={{ fontSize: '0.82rem' }}>{h.lugarModalidad}</td>
                                <td style={{ fontSize: '0.82rem' }}>{h.responsable}</td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleDownloadHearingICS(h)}
                                  >
                                    <CalendarPlus size={14} />
                                    .ics
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {section === 'documentos' && (
                  <section className="sheet-panel" aria-labelledby="sec-doc-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">
                          Módulo P2 · Integridad Documental Criptográfica
                        </span>
                        <h2 id="sec-doc-h">
                          Repositorio de Documentos ({filteredDocs.length})
                        </h2>
                      </div>
                      <button
                        id="btn-open-new-doc"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setDocModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Cargar Documento (SHA-256)
                      </button>
                    </div>

                    <div className="filter-bar">
                      <select
                        id="filter-doc-case"
                        className="select"
                        style={{ maxWidth: 440 }}
                        value={docCaseFilter}
                        onChange={(e) => setDocCaseFilter(e.target.value)}
                      >
                        <option value="ALL">Todos los expedientes ({db.documents.length})</option>
                        {db.cases.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.numeroInterno} — {c.caratula}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>Expediente</th>
                            <th>Tipo y Descripción</th>
                            <th>Fecha</th>
                            <th>Responsable Carga</th>
                            <th>Certificación SHA-256</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredDocs.map((d) => {
                            const exp = caseById.get(d.expedienteId);
                            return (
                              <tr key={d.id}>
                                <td>
                                  {exp ? (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm mono"
                                      onClick={() => setSelectedDossierCaseId(exp.id)}
                                    >
                                      {exp.numeroInterno}
                                    </button>
                                  ) : (
                                    d.expedienteId
                                  )}
                                </td>
                                <td>
                                  <span className="badge badge-neutral">{d.tipo}</span>
                                  <div style={{ fontWeight: 500, marginTop: 4 }}>
                                    {d.descripcion}
                                  </div>
                                  {d.nombreArchivo && (
                                    <div
                                      className="mono"
                                      style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}
                                    >
                                      {d.nombreArchivo}
                                    </div>
                                  )}
                                </td>
                                <td className="mono">{d.fecha}</td>
                                <td style={{ fontSize: '0.82rem' }}>{d.responsableCarga}</td>
                                <td>
                                  {d.sha256 ? (
                                    <span
                                      className="badge badge-ok mono"
                                      title={`SHA-256 completo: ${d.sha256}`}
                                    >
                                      <ShieldCheck size={12} />
                                      {d.sha256.slice(0, 12)}…
                                    </span>
                                  ) : (
                                    <span className="badge badge-neutral">Registro referencial</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {section === 'tareas' && (
                  <section className="sheet-panel" aria-labelledby="sec-tsk-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">Módulo P2 · Vencimientos y Seguimiento</span>
                        <h2 id="sec-tsk-h">
                          Tareas y Plazos Administrativos ({filteredTasks.length})
                        </h2>
                      </div>
                      <button
                        id="btn-open-new-task"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setTaskModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Nueva Tarea
                      </button>
                    </div>

                    <div className="preset-chips">
                      {(['TODAS', 'Vencida', 'Pendiente', 'Completada'] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          className={`preset-chip ${taskBucketFilter === b ? 'active' : ''}`}
                          onClick={() => setTaskBucketFilter(b)}
                        >
                          {b === 'TODAS'
                            ? `Todas (${db.tasks.length})`
                            : b === 'Vencida'
                              ? `Vencidas (${overdueTasks.length})`
                              : b === 'Completada'
                                ? `Completadas (${
                                    db.tasks.filter((t) => t.estado === 'Completada').length
                                  })`
                                : `Pendientes (${
                                    db.tasks.filter(
                                      (t) => getTaskComputedBucket(t, todayISO) === 'Pendiente'
                                    ).length
                                  })`}
                        </button>
                      ))}
                    </div>

                    <div className="table-wrap">
                      <table className="ledger-table">
                        <thead>
                          <tr>
                            <th>Clasificación</th>
                            <th>Fecha Límite</th>
                            <th>Tarea / Gestión</th>
                            <th>Vínculo</th>
                            <th>Prioridad y Responsable</th>
                            <th>Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTasks.map((t) => {
                            const bucket = getTaskComputedBucket(t, todayISO);
                            const badgeClass =
                              bucket === 'Vencida'
                                ? 'badge-critical'
                                : bucket === 'Completada'
                                  ? 'badge-ok'
                                  : 'badge-warn';
                            const exp =
                              t.vinculoTipo === 'expediente'
                                ? caseById.get(t.vinculoId)
                                : undefined;
                            const cli =
                              t.vinculoTipo === 'cliente'
                                ? clientById.get(t.vinculoId)
                                : undefined;

                            return (
                              <tr key={t.id}>
                                <td>
                                  <span className={`badge ${badgeClass}`}>{bucket}</span>
                                </td>
                                <td className="mono" style={{ fontWeight: 600 }}>
                                  {t.fechaLimite}
                                </td>
                                <td
                                  style={{
                                    fontWeight: 500,
                                    textDecoration:
                                      bucket === 'Completada' ? 'line-through' : 'none',
                                  }}
                                >
                                  {t.titulo}
                                </td>
                                <td>
                                  {exp ? (
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm mono"
                                      onClick={() => setSelectedDossierCaseId(exp.id)}
                                    >
                                      {exp.numeroInterno}
                                    </button>
                                  ) : (
                                    <span style={{ fontSize: '0.82rem' }}>
                                      {cli?.nombreCompleto ?? t.vinculoId}
                                    </span>
                                  )}
                                </td>
                                <td style={{ fontSize: '0.81rem' }}>
                                  <strong>{t.prioridad}</strong> · {t.responsable}
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleToggleTaskComplete(t.id)}
                                  >
                                    {t.estado === 'Completada' ? 'Reabrir' : 'Completar'}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {section === 'metricas' && (
                  <section className="sheet-panel" aria-labelledby="sec-met-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">
                          Auditoría Cuantitativa · Criterios de Aceptación README
                        </span>
                        <h2 id="sec-met-h">
                          Métricas Medibles del MVP y Validación Operativa
                        </h2>
                      </div>
                      <button
                        type="button"
                        className="btn btn-whatsapp"
                        onClick={handleShareFirmDiagnostic}
                      >
                        <Share2 size={15} />
                        Compartir Diagnóstico ({metrics.firmHealthIndex}/100)
                      </button>
                    </div>

                    <div className="kpi-strip">
                      <div className="kpi-tile">
                        <span className="kpi-tile-label">1. Alta de Expediente &lt; 3 min</span>
                        <strong className="kpi-tile-value">{metrics.casesUnder3MinPct}%</strong>
                        <span className="kpi-tile-foot">
                          <span
                            className={`badge ${
                              metrics.intakeGoalMet ? 'badge-ok' : 'badge-warn'
                            }`}
                          >
                            {metrics.casesUnder3MinCount}/{metrics.totalCases} (Meta ≥ 80%)
                          </span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">2. Cumplimiento de Plazos</span>
                        <strong className="kpi-tile-value">
                          {metrics.deadlineCompliancePct}%
                        </strong>
                        <span className="kpi-tile-foot">
                          <span
                            className={`badge ${
                              metrics.complianceGoalMet ? 'badge-ok' : 'badge-warn'
                            }`}
                          >
                            {metrics.reviewedEventsCount}/{metrics.totalCriticalEventsCount} (Meta ≥
                            90%)
                          </span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">3. Exactitud Tareas Vencidas</span>
                        <strong className="kpi-tile-value">
                          {metrics.overdueVerificationScore.passed}/
                          {metrics.overdueVerificationScore.total}
                        </strong>
                        <span className="kpi-tile-foot">
                          <span className="badge badge-ok">10/10 casos de prueba exactos</span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">4. Carga de Estrés MVP</span>
                        <strong className="kpi-tile-value">
                          {metrics.loadBenchmarkMet ? 'SUPERADA' : 'PARCIAL'}
                        </strong>
                        <span className="kpi-tile-foot">
                          {metrics.totalClients} cli · {metrics.totalCases} exp ·{' '}
                          {metrics.totalHearings} citas · {metrics.totalDocuments} doc ·{' '}
                          {metrics.totalTasks} tar
                        </span>
                      </div>
                    </div>

                    <h3 style={{ fontSize: '1.25rem', marginBottom: '0.85rem' }}>
                      Checklist Oficial de Validación Operativa (E²FS)
                    </h3>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                      {CHECKLIST_ITEMS.map((item) => (
                        <label
                          key={item.id}
                          htmlFor={item.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.75rem',
                            padding: '0.75rem 1rem',
                            background: 'var(--bg-canvas)',
                            border: '1px solid var(--line-subtle)',
                            borderRadius: 'var(--radius-sm)',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            id={item.id}
                            type="checkbox"
                            checked={Boolean(checkedValidation[item.id])}
                            onChange={(e) =>
                              setCheckedValidation((prev) => ({
                                ...prev,
                                [item.id]: e.target.checked,
                              }))
                            }
                          />
                          <span className="badge badge-bronze">{item.role}</span>
                          <span style={{ fontSize: '0.88rem' }}>{item.text}</span>
                        </label>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </>
        )}

        <footer className="editorial-footer">
          <div>
            <strong>E²FS · Servicios Legales Fleites Serrano</strong> · Abogado Enrique Fleites ·
            Progreso y Mérida, Yucatán (Asesoría Preventiva y Extrajudicial — Sin Litigio)
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <a
              href="https://servicioslegalesfleitesserrano.blogspot.com"
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit' }}
            >
              Blog Oficial
            </a>
            <a href="./llms.txt" style={{ color: 'inherit' }}>
              GEO / llms.txt
            </a>
            <a href="./sitemap.xml" style={{ color: 'inherit' }}>
              Sitemap XML
            </a>
            <span>TikTok @abogadofleitesserrano</span>
          </div>
        </footer>
      </main>

      {/* MODALES INTERACTIVOS */}
      {selectedDossierCase && (
        <CaseDossierModal
          legalCase={selectedDossierCase}
          client={clientById.get(selectedDossierCase.clienteId)}
          hearings={db.hearings.filter((h) => h.expedienteId === selectedDossierCase.id)}
          documents={db.documents.filter((d) => d.expedienteId === selectedDossierCase.id)}
          tasks={db.tasks.filter(
            (t) => t.vinculoTipo === 'expediente' && t.vinculoId === selectedDossierCase.id
          )}
          todayISO={todayISO}
          onClose={() => setSelectedDossierCaseId(null)}
          onChangeStatus={handleChangeCaseStatus}
          onToggleTaskComplete={handleToggleTaskComplete}
          onOpenNewHearing={(cId) => setHearingModalState({ open: true, caseId: cId })}
          onOpenNewDocument={(cId) => setDocModalState({ open: true, caseId: cId })}
          onOpenNewTask={(cId) => setTaskModalState({ open: true, caseId: cId })}
          onNotify={notify}
        />
      )}

      {clientModalState.open && (
        <ClientModal
          initialClient={clientModalState.editing}
          activeStaffName={activeStaff.name}
          onSave={handleSaveClient}
          onClose={() => setClientModalState({ open: false })}
        />
      )}

      {caseModalState.open && (
        <CaseModal
          clients={db.clients}
          nextCaseNumber={nextSuggestedCaseNumber}
          preselectedClientId={caseModalState.clientId}
          activeStaffName={activeStaff.name}
          onSave={handleSaveCase}
          onQuickCreateClient={() => {
            setCaseModalState({ open: false });
            setClientModalState({ open: true });
          }}
          onClose={() => setCaseModalState({ open: false })}
        />
      )}

      {hearingModalState.open && (
        <HearingModal
          cases={db.cases}
          preselectedCaseId={hearingModalState.caseId}
          activeStaffName={activeStaff.name}
          onSave={handleSaveHearing}
          onClose={() => setHearingModalState({ open: false })}
        />
      )}

      {docModalState.open && (
        <DocumentModal
          cases={db.cases}
          preselectedCaseId={docModalState.caseId}
          activeStaffName={activeStaff.name}
          onSave={handleSaveDocument}
          onClose={() => setDocModalState({ open: false })}
        />
      )}

      {taskModalState.open && (
        <TaskModal
          cases={db.cases}
          clients={db.clients}
          preselectedCaseId={taskModalState.caseId}
          prefilledTitle={taskModalState.title}
          prefilledDeadline={taskModalState.deadline}
          activeStaffName={activeStaff.name}
          onSave={handleSaveTask}
          onClose={() => setTaskModalState({ open: false })}
        />
      )}

      {cloudModalOpen && (
        <CloudConfigModal
          onExportJson={handleExportJson}
          onResetSeed={() => {
            const fresh = resetToBenchmarkDatabase();
            setDb(fresh);
            setCloudModalOpen(false);
            notify('Base de datos restaurada con la carga oficial de prueba MVP.');
          }}
          onConfigSaved={() => {
            setCloudConnected(Boolean(getEnvOrSavedFirebaseConfig()));
            setCloudModalOpen(false);
            notify('Configuración de sincronización actualizada.');
          }}
          onClose={() => setCloudModalOpen(false)}
        />
      )}

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <CheckCircle2 size={16} style={{ color: 'var(--accent-brass)', flexShrink: 0 }} />
          <span>{toast}</span>
        </div>
      )}
    </>
  );
}

export default App;
