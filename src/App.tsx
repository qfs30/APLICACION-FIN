import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Scale,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  UserCog,
  Users,
  Video,
} from 'lucide-react';
import { AdminUsersPanel } from './components/AdminUsersPanel';
import { AuthModal } from './components/AuthModal';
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
import {
  getLocalSessionUser,
  getRoleLabel,
  listAllUsers,
  logoutCurrentUser,
  PRIMARY_ADMIN_EMAIL,
  subscribeFirebaseAuth,
} from './lib/authService';
import {
  clearLocalDatabase,
  deleteEntityFromFirestore,
  getEnvOrSavedFirebaseConfig,
  loadLocalDatabase,
  pullDatabaseFromFirestore,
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
  UserAccount,
} from './types/legal';

type TopExperienceMode = 'portal' | 'suite';
type SuiteSection =
  | 'radar'
  | 'expedientes'
  | 'clientes'
  | 'audiencias'
  | 'documentos'
  | 'tareas'
  | 'metricas'
  | 'usuarios';

const CHECKLIST_STORAGE_KEY = 'e2fs_validation_checklist_v1';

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
    text: 'Crear 3 expedientes reales y verificar registro en menos de 3 minutos.',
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
    role: 'Administrador',
    text: 'Verificar accesos, roles activos y respaldo de datos en Firestore o JSON.',
  },
];

function loadSavedChecklist(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(() => getLocalSessionUser());
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);

  // Visitantes no autenticados inician siempre en el Portal Público (sin ver datos internos)
  const [mode, setMode] = useState<TopExperienceMode>(() =>
    getLocalSessionUser()?.active ? 'suite' : 'portal'
  );
  const [section, setSection] = useState<SuiteSection>('radar');
  const [db, setDb] = useState<FleiserDatabase>(() => loadLocalDatabase());
  const [cloudConnected, setCloudConnected] = useState<boolean>(
    () => Boolean(getEnvOrSavedFirebaseConfig())
  );
  const [toast, setToast] = useState<string | null>(null);

  // Estado del Embudo Comercial de Solicitud de Diagnóstico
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

  // Checklist de validación real (inicia sin marcar y se guarda localmente)
  const [checkedValidation, setCheckedValidation] =
    useState<Record<string, boolean>>(loadSavedChecklist);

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

  const isAdmin = Boolean(currentUser && currentUser.active && currentUser.role === 'admin');
  const isAuthorizedStaff = Boolean(currentUser && currentUser.active);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  }, []);

  const refreshUsersList = useCallback(async () => {
    const list = await listAllUsers();
    setAllUsers(list);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    saveLocalDatabase(db);
  }, [db]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedValidation));
    }
  }, [checkedValidation]);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    subscribeFirebaseAuth((user) => {
      setCurrentUser(user);
      if (user?.active) {
        refreshUsersList();
      }
    }).then((fn) => {
      unsub = fn;
    });
    return () => {
      unsub?.();
    };
  }, [cloudConnected, refreshUsersList]);

  useEffect(() => {
    if (!isAuthorizedStaff) return;
    refreshUsersList();
  }, [isAuthorizedStaff, refreshUsersList]);

  useEffect(() => {
    if (!cloudConnected || !isAuthorizedStaff) return;
    pullDatabaseFromFirestore().then((remote) => {
      if (remote) {
        setDb(remote);
        notify('Datos reales sincronizados desde Cloud Firestore.');
      }
    });
  }, [cloudConnected, isAuthorizedStaff, notify]);

  // Lista real de responsables (solo cuentas activas registradas, nunca nombres inventados)
  const activeStaffMembers: StaffMember[] = useMemo(() => {
    const activeAccounts = allUsers.filter((u) => u.active);
    if (activeAccounts.length > 0) {
      return activeAccounts.map((u) => ({
        id: u.id,
        name: u.name,
        role: u.role,
        roleLabel: getRoleLabel(u.role),
        email: u.email,
      }));
    }
    if (currentUser) {
      return [
        {
          id: currentUser.id,
          name: currentUser.name,
          role: currentUser.role,
          roleLabel: getRoleLabel(currentUser.role),
          email: currentUser.email,
        },
      ];
    }
    return [];
  }, [allUsers, currentUser]);

  const pendingUsersCount = useMemo(
    () => allUsers.filter((u) => !u.active).length,
    [allUsers]
  );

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

  // Alertas críticas y métricas reales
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

  // Manejo de sesión
  const handleAuthSuccess = (user: UserAccount) => {
    setCurrentUser(user);
    setAuthModalOpen(false);
    refreshUsersList();
    if (user.active) {
      setMode('suite');
      setSection('radar');
      notify(`Sesión iniciada como ${user.name} (${getRoleLabel(user.role)}).`);
    } else {
      setMode('suite');
      notify('Cuenta registrada. Queda pendiente de aprobación del Administrador.');
    }
  };

  const handleLogout = async () => {
    await logoutCurrentUser();
    setCurrentUser(null);
    setMode('portal');
    setSelectedDossierCaseId(null);
    notify('Sesión cerrada correctamente.');
  };

  const handleSwitchToSuite = () => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setMode('suite');
  };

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

  const handleDeleteClient = (clientId: string) => {
    if (!isAdmin) return;
    setDb((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
    }));
    deleteEntityFromFirestore('clients', clientId);
    notify('Cliente eliminado por el Administrador.');
  };

  const handleSaveCase = (legalCase: LegalCase) => {
    setDb((prev) => ({ ...prev, cases: [legalCase, ...prev.cases] }));
    syncEntityToFirestore('cases', legalCase);
    setCaseModalState({ open: false });
    setSelectedDossierCaseId(legalCase.id);
    notify(`Expediente ${legalCase.numeroInterno} creado en ${legalCase.tiempoAltaSegundos}s.`);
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

  const nextSuggestedCaseNumber = `E2FS-${new Date().getFullYear()}-${String(
    db.cases.length + 1
  ).padStart(3, '0')}`;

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
              setMode(isAuthorizedStaff ? 'suite' : 'portal');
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
            <button
              id="tab-mode-suite"
              type="button"
              role="tab"
              aria-selected={mode === 'suite'}
              className={`mode-tab ${mode === 'suite' ? 'active' : ''}`}
              onClick={handleSwitchToSuite}
            >
              {isAuthorizedStaff ? <Briefcase size={15} /> : <Lock size={14} />}
              Suite Operativa{isAuthorizedStaff ? ` (${db.cases.length})` : ''}
            </button>
          </div>

          <div className="masthead-actions">
            {currentUser ? (
              <>
                <span className="badge badge-bronze" title={currentUser.email}>
                  <ShieldCheck size={13} />
                  {currentUser.name} · {getRoleLabel(currentUser.role)}
                </span>

                {isAdmin && (
                  <button
                    id="btn-cloud-sync"
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setCloudModalOpen(true)}
                    title="Configuración de Firebase y Respaldo (Solo Administrador)"
                  >
                    <Cloud size={14} />
                    {cloudConnected ? 'Firebase Activo' : 'Conectar Firebase'}
                  </button>
                )}

                <button
                  id="btn-logout"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleLogout}
                >
                  <LogOut size={14} />
                  Salir
                </button>
              </>
            ) : (
              <button
                id="btn-open-auth"
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setAuthModalOpen(true)}
              >
                <LogIn size={14} />
                Iniciar Sesión
              </button>
            )}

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
             (Cero datos ficticios; acceso interno protegido por cuenta)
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
                    id="btn-hero-login"
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => (currentUser ? setMode('suite') : setAuthModalOpen(true))}
                  >
                    <Lock size={15} />
                    {currentUser ? 'Ir a Mi Panel E²FS' : 'Acceso a Mi Cuenta'}
                  </button>
                </div>

                <div className="hero-proof-strip">
                  <div className="proof-stat">
                    <strong>100% Preventivo</strong>
                    <span>Contratos, gestión notarial, catastro e INSEJUPY sin litigio</span>
                  </div>
                  <div className="proof-stat">
                    <strong>Yucatán &amp; MX</strong>
                    <span>Atención en Progreso, Mérida, costa yucateca y remota</span>
                  </div>
                  <div className="proof-stat">
                    <strong>SHA-256 + RBAC</strong>
                    <span>Integridad documental y acceso privado por cuenta</span>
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
                  Envía el resumen de tu asunto para agendar videollamada, recibir propuesta
                  comercial formal y dar seguimiento digital.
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
                        placeholder="Nombre completo o empresa"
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
                        placeholder="Describe brevemente el trámite o contrato que necesitas"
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
                  </div>
                </div>
              </div>
            </section>

            {/* CALCULADORA PREVENTIVA MEXICANA */}
            <JudicialCalculator
              onNotify={notify}
              onConvertDeadlineToTask={
                isAuthorizedStaff
                  ? ({ titulo, fechaLimite }) => {
                      setMode('suite');
                      setSection('tareas');
                      setTaskModalState({
                        open: true,
                        title: titulo,
                        deadline: fechaLimite,
                      });
                    }
                  : undefined
              }
            />

            {/* SECCIÓN EDITORIAL GEO YUCATÁN */}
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
                    criptográfica <strong>SHA-256</strong> y el acceso operativo está restringido a
                    cuentas autenticadas y aprobadas por el Administrador titular.
                  </p>
                </article>
              </div>
            </section>
          </>
        ) : !currentUser ? (
          /* PANTALLA DE BLOQUEO SI NO HA INICIADO SESIÓN */
          <section className="sheet-panel" style={{ maxWidth: 560, margin: '2rem auto' }}>
            <span className="eyebrow">Acceso Privado · E²FS</span>
            <h1 style={{ fontSize: '1.7rem', marginTop: '0.35rem', marginBottom: '0.65rem' }}>
              Inicia sesión para entrar a la Suite Operativa
            </h1>
            <p style={{ color: 'var(--ink-secondary)', marginBottom: '1.25rem' }}>
              Cada usuario debe acceder con su propia cuenta. El titular (
              <strong>{PRIMARY_ADMIN_EMAIL}</strong>) administra los roles y aprueba los accesos del
              equipo.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setAuthModalOpen(true)}
              >
                <LogIn size={15} />
                Iniciar Sesión / Activar Cuenta
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setMode('portal')}
              >
                Volver al Portal Público
              </button>
            </div>
          </section>
        ) : !currentUser.active ? (
          /* PANTALLA DE CUENTA PENDIENTE DE APROBACIÓN POR EL ADMIN */
          <section className="sheet-panel" style={{ maxWidth: 600, margin: '2rem auto' }}>
            <span className="eyebrow">Cuenta Pendiente de Aprobación</span>
            <h1 style={{ fontSize: '1.65rem', marginTop: '0.35rem', marginBottom: '0.65rem' }}>
              Hola, {currentUser.name}
            </h1>
            <p style={{ color: 'var(--ink-secondary)', marginBottom: '1rem' }}>
              Tu cuenta (<span className="mono">{currentUser.email}</span>) fue registrada
              correctamente, pero por seguridad de los clientes y expedientes requiere aprobación
              del Administrador titular (<strong>{PRIMARY_ADMIN_EMAIL}</strong>) antes de acceder a
              la Suite Operativa.
            </p>
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setMode('portal')}
              >
                Ir al Portal Público y Calculadora
              </button>
              <button type="button" className="btn btn-primary" onClick={handleLogout}>
                <LogOut size={15} />
                Cerrar Sesión
              </button>
            </div>
          </section>
        ) : (
          /* =====================================================================
             VISTA 2: SUITE OPERATIVA AUTENTICADA E²FS (100% DATOS REALES)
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
                  Sesión: {currentUser.name} ({getRoleLabel(currentUser.role)}) ·{' '}
                  {formatHumanDateMX(todayISO)}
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
                  id="btn-new-case-quick"
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setCaseModalState({ open: true })}
                >
                  <Plus size={14} />
                  Expediente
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
                  <span className={`nav-count ${overdueTasks.length > 0 ? 'critical' : ''}`}>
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
                  <span className="nav-count">{db.cases.length}</span>
                </button>

                {isAdmin && (
                  <button
                    id="nav-usuarios"
                    type="button"
                    className={`nav-item ${section === 'usuarios' ? 'active' : ''}`}
                    onClick={() => setSection('usuarios')}
                  >
                    <span className="nav-item-left">
                      <UserCog size={16} />
                      Usuarios y Roles
                    </span>
                    <span className={`nav-count ${pendingUsersCount > 0 ? 'critical' : ''}`}>
                      {pendingUsersCount > 0 ? `${pendingUsersCount} pend.` : allUsers.length}
                    </span>
                  </button>
                )}

                <div className="staff-selector-box">
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    Cuenta Autenticada
                  </span>
                  <strong style={{ fontSize: '0.84rem' }}>{currentUser.name}</strong>
                  <span className="mono" style={{ fontSize: '0.73rem', color: 'var(--ink-muted)' }}>
                    {currentUser.email}
                  </span>
                  <span className="badge badge-bronze" style={{ width: 'fit-content' }}>
                    {getRoleLabel(currentUser.role)}
                  </span>
                </div>
              </nav>

              {/* CONTENIDO DINÁMICO DEL MÓDULO ACTIVO */}
              <div>
                {section === 'radar' && (
                  <>
                    <div className="kpi-strip">
                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Citas / Gestiones Próximos 7 Días</span>
                        <strong className="kpi-tile-value">{upcomingHearings7d.length}</strong>
                        <span className="kpi-tile-foot">
                          <span className="badge badge-warn">Ventana P1 activa</span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Tareas Vencidas</span>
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
                        <span className="kpi-tile-label">Expedientes Registrados</span>
                        <strong className="kpi-tile-value">{db.cases.length}</strong>
                        <span className="kpi-tile-foot">
                          {db.cases.length > 0
                            ? `${metrics.casesUnder3MinPct}% en < 3 min`
                            : 'Sin expedientes aún'}
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">Clientes Registrados</span>
                        <strong className="kpi-tile-value">{db.clients.length}</strong>
                        <span className="kpi-tile-foot">
                          {db.documents.length} documentos · {db.tasks.length} tareas
                        </span>
                      </div>
                    </div>

                    {db.clients.length === 0 && db.cases.length === 0 && (
                      <section className="sheet-panel">
                        <span className="eyebrow">Base Limpia · Cero Información Ficticia</span>
                        <h2 style={{ fontSize: '1.4rem', marginTop: '0.25rem', marginBottom: '0.5rem' }}>
                          Tu espacio de trabajo está listo para tus primeros clientes reales
                        </h2>
                        <p style={{ color: 'var(--ink-secondary)', marginBottom: '1rem' }}>
                          Comienza registrando un cliente real y abriendo su expediente. El
                          cronómetro medirá automáticamente tu tiempo de alta (meta menor a 3
                          minutos).
                        </p>
                        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() => setClientModalState({ open: true })}
                          >
                            <Plus size={15} />
                            Registrar Primer Cliente
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setSection('usuarios')}
                            >
                              <UserCog size={15} />
                              Gestionar Cuentas y Colaboradores
                            </button>
                          )}
                        </div>
                      </section>
                    )}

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
                            Ver agenda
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
                            Ver tareas
                          </button>
                        </div>

                        <div className="alert-list">
                          {overdueTasks.length === 0 ? (
                            <p style={{ color: 'var(--status-ok)', fontWeight: 600 }}>
                              Cero tareas vencidas.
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
                        {activeStaffMembers.map((s) => (
                          <option key={s.id} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {filteredCases.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '1rem 0' }}>
                        No hay expedientes registrados aún. Crea un cliente y abre el primer
                        expediente real.
                      </p>
                    ) : (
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
                    )}
                  </section>
                )}

                {section === 'clientes' && (
                  <section className="sheet-panel" aria-labelledby="sec-cli-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">Módulo P1 · Cartera Real de Clientes</span>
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

                    {filteredClients.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '1rem 0' }}>
                        Aún no hay clientes registrados. Haz clic en &ldquo;Registrar Cliente&rdquo;
                        para dar de alta el primero.
                      </p>
                    ) : (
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
                                      {isAdmin && (
                                        <button
                                          type="button"
                                          className="btn btn-ghost btn-sm"
                                          onClick={() => handleDeleteClient(cl.id)}
                                          title="Eliminar cliente (Solo Administrador)"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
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

                    {filteredHearings.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '1rem 0' }}>
                        No hay citas registradas en este filtro.
                      </p>
                    ) : (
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
                    )}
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

                    {filteredDocs.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '1rem 0' }}>
                        Aún no se han cargado documentos.
                      </p>
                    ) : (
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
                                      <span className="badge badge-neutral">
                                        Registro referencial
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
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

                    {filteredTasks.length === 0 ? (
                      <p style={{ color: 'var(--ink-muted)', padding: '1rem 0' }}>
                        No hay tareas registradas en este filtro.
                      </p>
                    ) : (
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
                    )}
                  </section>
                )}

                {section === 'metricas' && (
                  <section className="sheet-panel" aria-labelledby="sec-met-h">
                    <div className="section-header">
                      <div>
                        <span className="eyebrow">
                          Auditoría Cuantitativa Real · Criterios MVP
                        </span>
                        <h2 id="sec-met-h">Métricas Operativas de tu Despacho</h2>
                      </div>
                    </div>

                    <div className="kpi-strip">
                      <div className="kpi-tile">
                        <span className="kpi-tile-label">1. Alta de Expediente &lt; 3 min</span>
                        <strong className="kpi-tile-value">
                          {metrics.totalCases > 0 ? `${metrics.casesUnder3MinPct}%` : '—'}
                        </strong>
                        <span className="kpi-tile-foot">
                          {metrics.casesUnder3MinCount}/{metrics.totalCases} (Meta ≥ 80%)
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">2. Cumplimiento de Plazos</span>
                        <strong className="kpi-tile-value">
                          {metrics.totalCriticalEventsCount > 0
                            ? `${metrics.deadlineCompliancePct}%`
                            : '—'}
                        </strong>
                        <span className="kpi-tile-foot">
                          {metrics.reviewedEventsCount}/{metrics.totalCriticalEventsCount} (Meta ≥
                          90%)
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">3. Motor de Tareas Vencidas</span>
                        <strong className="kpi-tile-value">
                          {metrics.overdueVerificationScore.passed}/
                          {metrics.overdueVerificationScore.total}
                        </strong>
                        <span className="kpi-tile-foot">
                          <span className="badge badge-ok">10/10 casos verificados</span>
                        </span>
                      </div>

                      <div className="kpi-tile">
                        <span className="kpi-tile-label">4. Registros Reales</span>
                        <strong className="kpi-tile-value">{metrics.totalCases} exp.</strong>
                        <span className="kpi-tile-foot">
                          {metrics.totalClients} cli · {metrics.totalHearings} citas ·{' '}
                          {metrics.totalDocuments} doc · {metrics.totalTasks} tar
                        </span>
                      </div>
                    </div>

                    <h3 style={{ fontSize: '1.25rem', marginBottom: '0.85rem' }}>
                      Checklist de Validación Operativa (E²FS)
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

                {section === 'usuarios' && isAdmin && (
                  <AdminUsersPanel
                    users={allUsers}
                    currentUser={currentUser}
                    onRefreshUsers={refreshUsersList}
                    onNotify={notify}
                  />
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
      {authModalOpen && (
        <AuthModal onSuccess={handleAuthSuccess} onClose={() => setAuthModalOpen(false)} />
      )}

      {selectedDossierCase && isAuthorizedStaff && (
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

      {clientModalState.open && isAuthorizedStaff && currentUser && (
        <ClientModal
          initialClient={clientModalState.editing}
          activeStaffName={currentUser.name}
          onSave={handleSaveClient}
          onClose={() => setClientModalState({ open: false })}
        />
      )}

      {caseModalState.open && isAuthorizedStaff && currentUser && (
        <CaseModal
          clients={db.clients}
          staffMembers={activeStaffMembers}
          nextCaseNumber={nextSuggestedCaseNumber}
          preselectedClientId={caseModalState.clientId}
          activeStaffName={currentUser.name}
          onSave={handleSaveCase}
          onQuickCreateClient={() => {
            setCaseModalState({ open: false });
            setClientModalState({ open: true });
          }}
          onClose={() => setCaseModalState({ open: false })}
        />
      )}

      {hearingModalState.open && isAuthorizedStaff && currentUser && (
        <HearingModal
          cases={db.cases}
          staffMembers={activeStaffMembers}
          preselectedCaseId={hearingModalState.caseId}
          activeStaffName={currentUser.name}
          onSave={handleSaveHearing}
          onClose={() => setHearingModalState({ open: false })}
        />
      )}

      {docModalState.open && isAuthorizedStaff && currentUser && (
        <DocumentModal
          cases={db.cases}
          staffMembers={activeStaffMembers}
          preselectedCaseId={docModalState.caseId}
          activeStaffName={currentUser.name}
          onSave={handleSaveDocument}
          onClose={() => setDocModalState({ open: false })}
        />
      )}

      {taskModalState.open && isAuthorizedStaff && currentUser && (
        <TaskModal
          cases={db.cases}
          clients={db.clients}
          staffMembers={activeStaffMembers}
          preselectedCaseId={taskModalState.caseId}
          prefilledTitle={taskModalState.title}
          prefilledDeadline={taskModalState.deadline}
          activeStaffName={currentUser.name}
          onSave={handleSaveTask}
          onClose={() => setTaskModalState({ open: false })}
        />
      )}

      {cloudModalOpen && isAdmin && (
        <CloudConfigModal
          onExportJson={handleExportJson}
          onClearLocalData={() => {
            const empty = clearLocalDatabase();
            setDb(empty);
            setCloudModalOpen(false);
            notify('Datos locales vaciados correctamente.');
          }}
          onConfigSaved={() => {
            setCloudConnected(Boolean(getEnvOrSavedFirebaseConfig()));
            setCloudModalOpen(false);
            notify('Configuración de Firebase actualizada.');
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
