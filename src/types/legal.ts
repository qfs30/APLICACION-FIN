export type UserRole = 'admin' | 'abogado' | 'auxiliar';

export interface UserAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  authProvider: 'local' | 'firebase';
}

export interface StaffMember {
  id: string;
  name: string;
  role: UserRole;
  roleLabel: string;
  email: string;
}

export interface Client {
  id: string;
  nombreCompleto: string;
  documentoIdentificacion: string; // RFC, CURP o INE
  telefono: string;
  email: string;
  domicilio: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type LegalMatter =
  | 'Inmobiliario'
  | 'Notarial'
  | 'Corporativo'
  | 'Civil'
  | 'Familiar'
  | 'Laboral'
  | 'Administrativo'
  | 'Mercantil'
  | 'Amparo'
  | 'Penal';

export type CaseStatus =
  | 'Activo'
  | 'En trámite'
  | 'En sentencia'
  | 'Suspendido'
  | 'Concluido';

export interface LegalCase {
  id: string;
  clienteId: string;
  caratula: string;
  numeroInterno: string;
  expedienteJudicial: string; // Folio registral / catastral / administrativo o notarial
  materia: LegalMatter;
  juzgado: string; // Dependencia, Registro, Catastro o Notaría coordinada
  estado: CaseStatus;
  responsable: string;
  fechaAlta: string; // YYYY-MM-DD
  tiempoAltaSegundos: number;
  publicShareToken: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface Hearing {
  id: string;
  expedienteId: string;
  tipo: string; // Cita, firma notarial, comparecencia administrativa o videollamada
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:mm
  lugarModalidad: string;
  responsable: string;
  revisadaAntesVencimiento: boolean;
  notas: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type DocumentType =
  | 'Contrato / Convenio'
  | 'Gestión Notarial / Escritura'
  | 'Cédula / Plano Catastral (INSEJUPY)'
  | 'Apostilla / Legalización'
  | 'Permiso de Viaje para Menores'
  | 'Compliance / Laboral Preventivo'
  | 'Acta / Documento Corporativo'
  | 'Dictamen Jurídico Preventivo';

export interface LegalDocument {
  id: string;
  expedienteId: string;
  tipo: DocumentType | string;
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  responsableCarga: string;
  nombreArchivo: string;
  tamanoBytes: number;
  sha256: string;
  urlReferencia: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export type TaskStatus = 'Pendiente' | 'En progreso' | 'Completada';
export type TaskPriority = 'Alta' | 'Media' | 'Baja';
export type ComputedTaskBucket = 'Pendiente' | 'Completada' | 'Vencida';

export interface LegalTask {
  id: string;
  vinculoTipo: 'expediente' | 'cliente';
  vinculoId: string;
  titulo: string;
  responsable: string;
  fechaLimite: string; // YYYY-MM-DD
  estado: TaskStatus;
  prioridad: TaskPriority;
  revisadaAntesVencimiento: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface FleiserDatabase {
  clients: Client[];
  cases: LegalCase[];
  hearings: Hearing[];
  documents: LegalDocument[];
  tasks: LegalTask[];
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export interface UpcomingHearingAlert {
  hearing: Hearing;
  daysUntil: number;
  urgencyLevel: 'hoy' | 'inminente' | 'proxima';
}

export interface MvpMetricsReport {
  totalClients: number;
  totalCases: number;
  totalHearings: number;
  totalDocuments: number;
  totalTasks: number;
  casesUnder3MinCount: number;
  casesUnder3MinPct: number;
  avgIntakeSeconds: number;
  intakeGoalMet: boolean; // >= 80% under 180s
  reviewedEventsCount: number;
  totalCriticalEventsCount: number;
  deadlineCompliancePct: number;
  complianceGoalMet: boolean; // >= 90%
  overdueTasksCount: number;
  overdueVerificationScore: {
    passed: number;
    total: number;
    allMatched: boolean;
  };
  loadBenchmarkMet: boolean; // >= 20 clients, 30 cases, 15 hearings, 25 docs, 40 tasks
  firmHealthIndex: number; // 0-100 composite index for shareable diagnostics
}

export type SurtimientoRegime = 'dia_siguiente' | 'mismo_dia';
export type DeadlineDayType = 'habiles_judiciales' | 'naturales';

export interface ExcludedNonWorkingDay {
  fecha: string;
  motivo: string;
}

export interface JudicialDeadlineResult {
  fechaNotificacion: string;
  fechaSurteEfectos: string;
  fechaInicioComputo: string;
  fechaVencimientoFatal: string;
  diasTermino: number;
  tipoDias: DeadlineDayType;
  regimenSurtimiento: SurtimientoRegime;
  diasComputados: string[];
  diasInhabilesExcluidos: ExcludedNonWorkingDay[];
  fundamentoLegal: string;
  resumenEjecutivo: string;
  whatsappShareText: string;
}
