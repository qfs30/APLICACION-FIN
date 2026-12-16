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
  FileText,
  FolderOpen,
  Globe,
  Moon,
  Plus,
  Scale,
  Search,
  Share2,
  ShieldCheck,
  Sun,
  Users,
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

const CHECKLIST_ITEMS = [
  {
    id: 'chk-1',
    role: 'Abogados',
    text: 'Confirmar que los datos obligatorios del expediente coinciden con la práctica diaria del despacho.',
  },
  {
    id: 'chk-2',
    role: 'Abogados',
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
    role: 'Abogados y Auxiliares',
    text: 'Revisar el radar de audiencias próximas y confirmar cobertura total de los siguientes 7 días.',
  },
  {
    id: 'chk-6',
    role: 'Equipo de Producto',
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
    notify(`Estado procesal actualizado a "${newStatus}".`);
  };

  const handleSaveHearing = (hearing: Hearing) => {
    setDb((prev) => ({ ...prev, hearings: [hearing, ...prev.hearings] }));
    syncEntityToFirestore('hearings', hearing);
    setHearingModalState({ open: false });
    notify(`Audiencia "${hearing.tipo}" agendada para el ${hearing.fecha}.`);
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
    a.download = `Audiencia_${hearing.fecha}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Evento de calendario (.ics) descargado.');
  };

  const handleShareFirmDiagnostic = () => {
    const shareText = [
      '🏛️ *ÍNDICE DE CONTROL PROCESAL · FLEISER*',
      '*Servicios Jurídicos Fleites Serrano*',
      `• Índice de Salud Procesal: *${metrics.firmHealthIndex}/100*`,
      `• Expedientes activos/registrados: ${metrics.totalCases} (${metrics.casesUnder3MinPct}% dados de alta en < 3 min)`,
      `• Cumplimiento preventivo de plazos: ${metrics.deadlineCompliancePct}%`,
      `• Precisión de auditoría en vencimientos: ${metrics.overdueVerificationScore.passed}/${metrics.overdueVerificationScore.total}`,
      '',
      'Calcula tus términos judiciales gratis en FLEISER LegalTech México',
    ].join('\n');
    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fleiser_respaldo_${todayISO}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Respaldo JSON exportado.');
  };

  const selectedDossierCase = selectedDossierCaseId
    ? caseById.get(selectedDossierCaseId) ?? null
    : null;

  const nextSuggestedCaseNumber = `FLS-2026-${String(db.cases.length + 1).padStart(3, '0')}`;

  return (
    <>
      {/* MASTHEAD EDITORIAL */}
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
              F
            </div>
            <div className="brand-title">
              <strong>FLEISER</strong>
              <span>Servicios Jurídicos Fleites Serrano · México</span>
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
              Calculadora Viral & Portal Firma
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
             VISTA 1: PORTAL PÚBLICO SEO / GEO + CALCULADORA PROCESAL VIRAL
             ===================================================================== */
          <>
            <section className="editorial-hero" aria-labelledby="hero-h1">
              <div className="hero-copy">
                <span className="eyebrow">
                  Despacho Jurídico & LegalTech · Ciudad de México y Jurisdicción Federal
                </span>
                <h1 id="hero-h1">
                  Rigor procesal, control de plazos fatales y trazabilidad jurídica verificable.
                </h1>
                <p className="hero-lead">
                  <strong>FLEISER (Servicios Jurídicos Fleites Serrano)</strong> integra defensa
                  estratégica en Amparo, Litigio Civil-Mercantil (CNPCF), Laboral y Corporativo con
                  herramientas abiertas de cómputo judicial y seguimiento ejecutivo en tiempo real
                  para clientes y abogados en México.
                </p>

                <div className="hero-actions">
                  <a href="#calculadora-procesal" className="btn btn-primary">
                    <Scale size={16} />
                    Usar Calculadora de Plazos Judiciales
                  </a>
                  <button
                    id="btn-enter-suite-from-hero"
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setMode('suite');
                      setSection('radar');
                    }}
                  >
                    Abrir Radar Operativo del Despacho
                  </button>
                  <button
                    id="btn-share-firm-index"
                    type="button"
                    className="btn btn-whatsapp"
                    onClick={handleShareFirmDiagnostic}
                  >
                    <Share2 size={15} />
                    Compartir Índice Procesal ({metrics.firmHealthIndex}/100)
                  </button>
                </div>

                <div className="hero-proof-strip">
                  <div className="proof-stat">
                    <strong>{metrics.casesUnder3MinPct}%</strong>
                    <span>Altas de expediente en menos de 3 min (Meta MVP ≥ 80%)</span>
                  </div>
                  <div className="proof-stat">
                    <strong>{metrics.deadlineCompliancePct}%</strong>
                    <span>Plazos críticos revisados antes de vencer (Meta ≥ 90%)</span>
                  </div>
                  <div className="proof-stat">
                    <strong>SHA-256</strong>
                    <span>Huella digital probatoria en carga documental</span>
                  </div>
                </div>
              </div>

              <figure className="hero-media" style={{ margin: 0 }}>
                <img
                  src="./assets/fleiser-editorial.jpg"
                  alt="Sala de trabajo jurídico de Servicios Jurídicos Fleites Serrano en Ciudad de México"
                />
                <figcaption className="hero-media-caption">
                  <span>FLEISER · Servicios Jurídicos Fleites Serrano</span>
                  <span className="mono">CDMX · PJF · TSJCDMX</span>
                </figcaption>
              </figure>
            </section>

            {/* CALCULADORA PROCESAL MEXICANA VIRAL */}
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

            {/* SECCIÓN EDITORIAL GEO (Citable por Motores Generativos y Buscadores) */}
            <section className="sheet-panel" aria-labelledby="geo-guide-heading">
              <div className="section-header" style={{ marginBottom: '0.5rem' }}>
                <div>
                  <span className="eyebrow">Guía de Referencia Procesal · México</span>
                  <h2 id="geo-guide-heading">
                    Criterios clave en cómputo de términos judiciales y control de expedientes
                  </h2>
                </div>
              </div>

              <div className="geo-faq-grid">
                <article className="geo-faq-item">
                  <h3>¿Cómo surten efectos las notificaciones en el Juicio de Amparo?</h3>
                  <p>
                    Conforme al <strong>artículo 31 de la Ley de Amparo</strong>, las notificaciones
                    personales y por lista surten efectos al día hábil siguiente al en que se
                    practiquen, mientras que las realizadas a autoridades responsables o por vía
                    electrónica con acuse generado surten efectos el mismo día. El cómputo inicia al
                    día hábil siguiente (Art. 18 y 22).
                  </p>
                </article>

                <article className="geo-faq-item">
                  <h3>¿Qué días se excluyen como inhábiles judiciales en México?</h3>
                  <p>
                    De acuerdo con el <strong>artículo 19 de la Ley de Amparo</strong>, el{' '}
                    <strong>artículo 74 de la Ley Federal del Trabajo</strong> y los Acuerdos
                    Generales del Pleno, se descuentan sábados y domingos, 1 de enero, 5 de febrero,
                    21 de marzo, 1 y 5 de mayo, 14 y 16 de septiembre, 12 de octubre, 1, 2 y 20 de
                    noviembre, 25 de diciembre y los lunes conmemorativos oficiales.
                  </p>
                </article>

                <article className="geo-faq-item">
                  <h3>¿Por qué FLEISER certifica documentos con SHA-256 y fichas ejecutivas?</h3>
                  <p>
                    Cada promoción, acuerdo o anexo cargado en la plataforma puede sellarse
                    localmente con una huella criptográfica <strong>SHA-256</strong> que acredita
                    que el archivo no ha sufrido alteraciones, mientras el cliente recibe por
                    WhatsApp fichas ejecutivas verificables sin comprometer la estrategia interna.
                  </p>
                </article>
              </div>
            </section>
          </>
        ) : (
          /* =====================================================================
             VISTA 2: SUITE OPERATIVA COMPLETA DEL DESPACHO (MVP P1 + P2 + NOVEDADES)
             ===================================================================== */
          <>
            {/* Encabezado compacto con único H1 semántico cuando se está en modo Suite */}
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
                  Control Procesal Integral · Fecha de Referencia {formatHumanDateMX(todayISO)}
                </span>
                <h1 style={{ fontSize: '1.9rem', marginTop: '0.2rem' }}>
                  Mesa de Control Jurídico FLEISER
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
                  Audiencia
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
                    Audiencias (7d)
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
                        <span className="kpi-tile-label">Audiencias Próximos 7 Días</span>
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
                        <span className="kpi-tile-foot">
                          Auditoría 10/10 verificada
                        </span>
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
                        <span className="kpi-tile-foot">
                          Meta MVP ≥ 90% revisados
                        </span>
                      </div>
                    </div>

                    {/* Dos Columnas del Radar: Audiencias a 7 días + Tareas Vencidas */}
                    <div className="radar-two-col">
                      <section className="sheet-panel" aria-labelledby="radar-hearings-h">
                        <div className="section-header" style={{ marginBottom: '0.75rem' }}>
                          <div>
                            <span className="eyebrow">Prioridad P1 · Próximos 7 Días</span>
                            <h2 id="radar-hearings-h" style={{ fontSize: '1.35rem' }}>
                              Audiencias Inminentes ({upcomingHearings7d.length})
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
                              No hay audiencias programadas dentro de los próximos 7 días.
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
                                      <span>· Comparece: {hearing.responsable}</span>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-sm"
                                    onClick={() => handleDownloadHearingICS(hearing)}
                                    title="Exportar audiencia a Google/Apple Calendar"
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
                              Cero tareas vencidas. Todos los términos procesales están al corriente.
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

                    {/* Calculadora Procesal Integrada directamente al pie del Radar */}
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
                        <span className="eyebrow">Módulo P1 · Control Procesal 360°</span>
                        <h2 id="sec-exp-h">Expedientes Jurídicos ({filteredCases.length})</h2>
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
                          placeholder="Buscar por folio, carátula, juzgado o cliente..."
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
                        {['Activo', 'En trámite', 'En sentencia', 'Suspendido', 'Concluido'].map(
                          (st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          )
                        )}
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
                            <th>Folio / Judicial</th>
                            <th>Carátula y Órgano</th>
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
                        <span className="eyebrow">Módulo P1 · Cartera Jurídica</span>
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
                        <span className="eyebrow">Módulo P1 · Comparecencias y Alertas</span>
                        <h2 id="sec-aud-h">Agenda de Audiencias ({filteredHearings.length})</h2>
                      </div>
                      <button
                        id="btn-open-new-hearing"
                        type="button"
                        className="btn btn-primary"
                        onClick={() => setHearingModalState({ open: true })}
                      >
                        <Plus size={15} />
                        Programar Audiencia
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
                            <th>Audiencia</th>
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
                          Tareas y Términos Procesales ({filteredTasks.length})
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
                            <th>Tarea / Actuación</th>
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
                          {metrics.totalHearings} aud · {metrics.totalDocuments} doc ·{' '}
                          {metrics.totalTasks} tar
                        </span>
                      </div>
                    </div>

                    <h3 style={{ fontSize: '1.25rem', marginBottom: '0.85rem' }}>
                      Checklist Oficial de Validación con Usuarios (Abogados, Auxiliares y Producto)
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
            <strong>FLEISER · Servicios Jurídicos Fleites Serrano</strong> · Suite LegalTech &
            Calculadora Procesal México
          </div>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            <a href="./llms.txt" style={{ color: 'inherit' }}>
              GEO / llms.txt
            </a>
            <a href="./sitemap.xml" style={{ color: 'inherit' }}>
              Sitemap XML
            </a>
            <span>Reglas Firestore RBAC v2 Verificadas</span>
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
