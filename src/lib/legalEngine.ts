import type {
  Client,
  ComputedTaskBucket,
  DeadlineDayType,
  ExcludedNonWorkingDay,
  FleiserDatabase,
  Hearing,
  JudicialDeadlineResult,
  LegalCase,
  LegalDocument,
  LegalTask,
  MvpMetricsReport,
  SurtimientoRegime,
  UpcomingHearingAlert,
  ValidationResult,
} from '../types/legal';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^\d{2}:\d{2}$/;

/**
 * Formatea una fecha local como YYYY-MM-DD sin desfase UTC.
 */
export function formatLocalISODate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseISODateLocal(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addCalendarDays(iso: string, days: number): string {
  const dt = parseISODateLocal(iso);
  dt.setDate(dt.getDate() + days);
  return formatLocalISODate(dt);
}

export function diffCalendarDays(fromIso: string, toIso: string): number {
  const a = parseISODateLocal(fromIso);
  const b = parseISODateLocal(toIso);
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatHumanDateMX(iso: string): string {
  if (!ISO_DATE_REGEX.test(iso)) return iso;
  const dt = parseISODateLocal(iso);
  return dt.toLocaleDateString('es-MX', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * P1 - Validación estricta de Clientes:
 * No se acepta guardar clientes sin nombre completo ni al menos un dato de contacto (teléfono o email).
 */
export function validateClient(
  input: Pick<
    Client,
    'nombreCompleto' | 'documentoIdentificacion' | 'telefono' | 'email' | 'domicilio'
  >
): ValidationResult {
  const errors: Record<string, string> = {};
  const name = (input.nombreCompleto || '').trim();
  const phone = (input.telefono || '').trim();
  const email = (input.email || '').trim();

  if (name.length < 3) {
    errors.nombreCompleto = 'El nombre completo o razón social del cliente es obligatorio.';
  }

  const digitsOnly = phone.replace(/\D/g, '');
  const hasValidPhone = digitsOnly.length >= 8;
  const hasValidEmail = email.length > 0 && EMAIL_REGEX.test(email);

  if (phone.length > 0 && !hasValidPhone) {
    errors.telefono = 'Ingrese un teléfono válido de al menos 8 dígitos.';
  }
  if (email.length > 0 && !hasValidEmail) {
    errors.email = 'Ingrese un correo electrónico con formato válido.';
  }
  if (!hasValidPhone && !hasValidEmail) {
    errors.contacto =
      'Debe registrar al menos un dato de contacto válido (teléfono o correo electrónico).';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * P1 - Validación estricta de Expedientes y Trámites
 */
export function validateCase(
  input: Pick<
    LegalCase,
    'clienteId' | 'caratula' | 'numeroInterno' | 'estado' | 'responsable' | 'fechaAlta' | 'materia'
  >
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!(input.clienteId || '').trim()) {
    errors.clienteId = 'Debe vincular el expediente a un cliente registrado.';
  }
  if ((input.caratula || '').trim().length < 4) {
    errors.caratula = 'La carátula o asunto del expediente es obligatoria.';
  }
  if ((input.numeroInterno || '').trim().length < 2) {
    errors.numeroInterno = 'El número interno de control es obligatorio.';
  }
  if (!(input.estado || '').trim()) {
    errors.estado = 'Seleccione el estado actual del trámite o expediente.';
  }
  if ((input.responsable || '').trim().length < 2) {
    errors.responsable = 'Asigne un responsable titular del asunto.';
  }
  if (!ISO_DATE_REGEX.test((input.fechaAlta || '').trim())) {
    errors.fechaAlta = 'La fecha de alta es obligatoria (AAAA-MM-DD).';
  }
  if (!(input.materia || '').trim()) {
    errors.materia = 'Seleccione la materia o área de gestión.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * P1 - Validación estricta de Citas / Comparecencias / Audiencias
 */
export function validateHearing(
  input: Pick<
    Hearing,
    'expedienteId' | 'tipo' | 'fecha' | 'hora' | 'lugarModalidad' | 'responsable'
  >
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!(input.expedienteId || '').trim()) {
    errors.expedienteId = 'Debe asociar la cita o comparecencia a un expediente.';
  }
  if ((input.tipo || '').trim().length < 3) {
    errors.tipo = 'Especifique el tipo de gestión, firma o comparecencia.';
  }
  if (!ISO_DATE_REGEX.test((input.fecha || '').trim())) {
    errors.fecha = 'Ingrese una fecha válida (AAAA-MM-DD).';
  }
  if (!TIME_REGEX.test((input.hora || '').trim())) {
    errors.hora = 'Ingrese una hora válida (HH:mm).';
  }
  if ((input.lugarModalidad || '').trim().length < 3) {
    errors.lugarModalidad = 'Indique la sede, notaría, dependencia o modalidad remota.';
  }
  if ((input.responsable || '').trim().length < 2) {
    errors.responsable = 'Indique el responsable asignado a la cita o comparecencia.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * P2 - Validación estricta de Documentos
 */
export function validateDocument(
  input: Pick<
    LegalDocument,
    'expedienteId' | 'tipo' | 'fecha' | 'descripcion' | 'responsableCarga'
  >
): ValidationResult {
  const errors: Record<string, string> = {};

  if (!(input.expedienteId || '').trim()) {
    errors.expedienteId = 'Seleccione el expediente al que pertenece el documento.';
  }
  if (!(input.tipo || '').trim()) {
    errors.tipo = 'Seleccione el tipo documental.';
  }
  if (!ISO_DATE_REGEX.test((input.fecha || '').trim())) {
    errors.fecha = 'La fecha del documento es obligatoria.';
  }
  if ((input.descripcion || '').trim().length < 4) {
    errors.descripcion = 'Agregue una descripción clara del instrumento o documento.';
  }
  if ((input.responsableCarga || '').trim().length < 2) {
    errors.responsableCarga = 'Indique el responsable de la carga documental.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * P2 - Validación estricta de Tareas
 */
export function validateTask(
  input: Pick<
    LegalTask,
    'vinculoTipo' | 'vinculoId' | 'titulo' | 'responsable' | 'fechaLimite' | 'estado' | 'prioridad'
  >
): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.vinculoTipo !== 'expediente' && input.vinculoTipo !== 'cliente') {
    errors.vinculoTipo = 'Seleccione si la tarea se vincula a un expediente o cliente.';
  }
  if (!(input.vinculoId || '').trim()) {
    errors.vinculoId = 'Seleccione el expediente o cliente vinculado.';
  }
  if ((input.titulo || '').trim().length < 3) {
    errors.titulo = 'Describa la gestión o término administrativo a cumplir.';
  }
  if ((input.responsable || '').trim().length < 2) {
    errors.responsable = 'Asigne un responsable.';
  }
  if (!ISO_DATE_REGEX.test((input.fechaLimite || '').trim())) {
    errors.fechaLimite = 'La fecha límite es obligatoria.';
  }
  if (!['Pendiente', 'En progreso', 'Completada'].includes(input.estado)) {
    errors.estado = 'Seleccione un estado válido.';
  }
  if (!['Alta', 'Media', 'Baja'].includes(input.prioridad)) {
    errors.prioridad = 'Seleccione la prioridad.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

/**
 * P2 - Clasificación determinista de Tareas Vencidas:
 * Toda tarea con fecha límite estrictamente anterior a referenceDateISO y estado !== 'Completada' es Vencida.
 */
export function isTaskOverdue(
  task: Pick<LegalTask, 'fechaLimite' | 'estado'>,
  referenceDateISO: string = formatLocalISODate()
): boolean {
  if (task.estado === 'Completada') return false;
  return task.fechaLimite < referenceDateISO;
}

export function getTaskComputedBucket(
  task: Pick<LegalTask, 'fechaLimite' | 'estado'>,
  referenceDateISO: string = formatLocalISODate()
): ComputedTaskBucket {
  if (task.estado === 'Completada') return 'Completada';
  if (isTaskOverdue(task, referenceDateISO)) return 'Vencida';
  return 'Pendiente';
}

/**
 * P1 - Avisos de citas y audiencias/comparecencias próximas dentro de los siguientes 7 días (hoy .. hoy + 7).
 */
export function getUpcomingHearings(
  hearings: Hearing[],
  referenceDateISO: string = formatLocalISODate(),
  windowDays = 7
): UpcomingHearingAlert[] {
  const maxDate = addCalendarDays(referenceDateISO, windowDays);
  return hearings
    .filter((h) => h.fecha >= referenceDateISO && h.fecha <= maxDate)
    .map((hearing) => {
      const daysUntil = diffCalendarDays(referenceDateISO, hearing.fecha);
      const urgencyLevel: UpcomingHearingAlert['urgencyLevel'] =
        daysUntil === 0 ? 'hoy' : daysUntil <= 2 ? 'inminente' : 'proxima';
      return { hearing, daysUntil, urgencyLevel };
    })
    .sort((a, b) => {
      if (a.hearing.fecha !== b.hearing.fecha) {
        return a.hearing.fecha.localeCompare(b.hearing.fecha);
      }
      return a.hearing.hora.localeCompare(b.hearing.hora);
    });
}

/**
 * Verificador automático de 10 casos de prueba canónicos para la métrica MVP de Tareas Vencidas (10/10).
 */
export function runCanonicalOverdueAudit(referenceDateISO: string = '2026-12-16'): {
  passed: number;
  total: number;
  allMatched: boolean;
} {
  const cases: Array<{
    task: Pick<LegalTask, 'fechaLimite' | 'estado'>;
    expectedOverdue: boolean;
  }> = [
    { task: { fechaLimite: '2026-12-15', estado: 'Pendiente' }, expectedOverdue: true },
    { task: { fechaLimite: '2026-12-01', estado: 'En progreso' }, expectedOverdue: true },
    { task: { fechaLimite: '2026-12-15', estado: 'Completada' }, expectedOverdue: false },
    { task: { fechaLimite: '2026-12-16', estado: 'Pendiente' }, expectedOverdue: false },
    { task: { fechaLimite: '2026-12-16', estado: 'En progreso' }, expectedOverdue: false },
    { task: { fechaLimite: '2026-12-17', estado: 'Pendiente' }, expectedOverdue: false },
    { task: { fechaLimite: '2026-11-30', estado: 'Pendiente' }, expectedOverdue: true },
    { task: { fechaLimite: '2025-12-31', estado: 'En progreso' }, expectedOverdue: true },
    { task: { fechaLimite: '2025-12-31', estado: 'Completada' }, expectedOverdue: false },
    { task: { fechaLimite: '2027-01-10', estado: 'Pendiente' }, expectedOverdue: false },
  ];

  let passed = 0;
  for (const c of cases) {
    if (isTaskOverdue(c.task, referenceDateISO) === c.expectedOverdue) {
      passed += 1;
    }
  }
  return { passed, total: cases.length, allMatched: passed === cases.length };
}

/**
 * Calcula en tiempo real todas las métricas iniciales medibles y criterios de aceptación del README.
 */
export function computeMvpMetrics(
  db: FleiserDatabase,
  referenceDateISO: string = formatLocalISODate()
): MvpMetricsReport {
  const totalClients = db.clients.length;
  const totalCases = db.cases.length;
  const totalHearings = db.hearings.length;
  const totalDocuments = db.documents.length;
  const totalTasks = db.tasks.length;

  const casesUnder3MinCount = db.cases.filter(
    (c) => typeof c.tiempoAltaSegundos === 'number' && c.tiempoAltaSegundos <= 180
  ).length;
  const casesUnder3MinPct =
    totalCases > 0 ? Math.round((casesUnder3MinCount / totalCases) * 1000) / 10 : 100;

  const avgIntakeSeconds =
    totalCases > 0
      ? Math.round(
          db.cases.reduce((acc, c) => acc + (c.tiempoAltaSegundos || 95), 0) / totalCases
        )
      : 0;

  const totalCriticalEventsCount = totalHearings + totalTasks;
  const reviewedHearings = db.hearings.filter((h) => h.revisadaAntesVencimiento).length;
  const reviewedTasks = db.tasks.filter(
    (t) => t.revisadaAntesVencimiento || t.estado === 'Completada'
  ).length;
  const reviewedEventsCount = reviewedHearings + reviewedTasks;

  const deadlineCompliancePct =
    totalCriticalEventsCount > 0
      ? Math.round((reviewedEventsCount / totalCriticalEventsCount) * 1000) / 10
      : 100;

  const overdueTasksCount = db.tasks.filter((t) => isTaskOverdue(t, referenceDateISO)).length;
  const overdueVerificationScore = runCanonicalOverdueAudit('2026-12-16');

  const loadBenchmarkMet =
    totalClients >= 20 &&
    totalCases >= 30 &&
    totalHearings >= 15 &&
    totalDocuments >= 25 &&
    totalTasks >= 40;

  const overduePenalty = totalTasks > 0 ? Math.min(25, (overdueTasksCount / totalTasks) * 55) : 0;
  const firmHealthIndex = Math.max(
    40,
    Math.min(
      100,
      Math.round(
        casesUnder3MinPct * 0.35 + deadlineCompliancePct * 0.5 + 15 - overduePenalty
      )
    )
  );

  return {
    totalClients,
    totalCases,
    totalHearings,
    totalDocuments,
    totalTasks,
    casesUnder3MinCount,
    casesUnder3MinPct,
    avgIntakeSeconds,
    intakeGoalMet: casesUnder3MinPct >= 80,
    reviewedEventsCount,
    totalCriticalEventsCount,
    deadlineCompliancePct,
    complianceGoalMet: deadlineCompliancePct >= 90,
    overdueTasksCount,
    overdueVerificationScore,
    loadBenchmarkMet,
    firmHealthIndex,
  };
}

/**
 * Calendario de días inhábiles oficiales en México (Art. 74 LFT y Art. 19 Ley de Amparo).
 */
function nthMondayOfMonth(year: number, monthZeroIndexed: number, nth: number): string {
  const first = new Date(year, monthZeroIndexed, 1, 12, 0, 0);
  const dayOfWeek = first.getDay();
  const offset = (1 - dayOfWeek + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatLocalISODate(new Date(year, monthZeroIndexed, day, 12, 0, 0));
}

export function getMexicanJudicialHolidayReason(iso: string): string | null {
  const dt = parseISODateLocal(iso);
  const dow = dt.getDay();
  if (dow === 0) return 'Domingo (inhábil oficial)';
  if (dow === 6) return 'Sábado (inhábil oficial)';

  const year = dt.getFullYear();
  const mmdd = iso.slice(5);

  const fixedHolidays: Record<string, string> = {
    '01-01': '1 de enero — Año Nuevo (Art. 74 LFT / Art. 19 Ley de Amparo)',
    '02-05': '5 de febrero — Aniversario de la Constitución (Art. 19 Ley de Amparo)',
    '03-21': '21 de marzo — Natalicio de Benito Juárez (Art. 19 Ley de Amparo)',
    '05-01': '1 de mayo — Día del Trabajo (Art. 74 LFT / Art. 19 Ley de Amparo)',
    '05-05': '5 de mayo — Conmemoración Batalla de Puebla (Art. 19 Ley de Amparo)',
    '09-14': '14 de septiembre — Inhábil oficial calendario federal (Art. 19 Ley de Amparo)',
    '09-16': '16 de septiembre — Independencia de México (Art. 74 LFT / Art. 19 Ley de Amparo)',
    '10-12': '12 de octubre — Día inhábil calendario federal (Art. 19 Ley de Amparo)',
    '11-01': '1 de noviembre — Inhábil administrativo / PJF',
    '11-02': '2 de noviembre — Inhábil administrativo / PJF',
    '11-20': '20 de noviembre — Revolución Mexicana (Art. 19 Ley de Amparo)',
    '12-25': '25 de diciembre — Navidad (Art. 74 LFT / Art. 19 Ley de Amparo)',
  };

  if (fixedHolidays[mmdd]) return fixedHolidays[mmdd];

  if (iso === nthMondayOfMonth(year, 1, 1)) {
    return 'Primer lunes de febrero — Conmemoración Constitucional (Art. 74 LFT)';
  }
  if (iso === nthMondayOfMonth(year, 2, 3)) {
    return 'Tercer lunes de marzo — Natalicio de Benito Juárez (Art. 74 LFT)';
  }
  if (iso === nthMondayOfMonth(year, 10, 3)) {
    return 'Tercer lunes de noviembre — Conmemoración Revolución Mexicana (Art. 74 LFT)';
  }

  return null;
}

function nextWorkingJudicialDay(
  startIso: string,
  includeSameDay: boolean,
  excludedCollector?: ExcludedNonWorkingDay[]
): string {
  let cursor = includeSameDay ? startIso : addCalendarDays(startIso, 1);
  while (true) {
    const reason = getMexicanJudicialHolidayReason(cursor);
    if (!reason) return cursor;
    if (excludedCollector && !excludedCollector.some((e) => e.fecha === cursor)) {
      excludedCollector.push({ fecha: cursor, motivo: reason });
    }
    cursor = addCalendarDays(cursor, 1);
  }
}

/**
 * Calculadora de Plazos Administrativos, Registrales y Contractuales (México y Yucatán):
 * Determina fecha en que surte efectos, inicio del cómputo y fecha límite.
 */
export function calculateMexicanJudicialDeadline(params: {
  fechaNotificacion: string;
  diasTermino: number;
  regimenSurtimiento: SurtimientoRegime;
  tipoDias: DeadlineDayType;
  materiaLabel?: string;
}): JudicialDeadlineResult {
  const diasTermino = Math.max(1, Math.min(365, Math.floor(params.diasTermino || 1)));
  const excluded: ExcludedNonWorkingDay[] = [];

  if (params.tipoDias === 'naturales') {
    const fechaSurteEfectos =
      params.regimenSurtimiento === 'mismo_dia'
        ? params.fechaNotificacion
        : addCalendarDays(params.fechaNotificacion, 1);
    const fechaInicioComputo = addCalendarDays(fechaSurteEfectos, 1);
    const diasComputados: string[] = [];
    for (let i = 0; i < diasTermino; i += 1) {
      diasComputados.push(addCalendarDays(fechaInicioComputo, i));
    }
    const fechaVencimientoFatal = diasComputados[diasComputados.length - 1];
    const fundamentoLegal =
      'Cómputo en días naturales conforme a plazo contractual, notarial o administrativo aplicable.';
    const resumenEjecutivo = `Notificación/Inicio: ${formatHumanDateMX(
      params.fechaNotificacion
    )} · Surte efectos: ${formatHumanDateMX(
      fechaSurteEfectos
    )} · Fecha límite (${diasTermino} días naturales): ${formatHumanDateMX(
      fechaVencimientoFatal
    )}.`;
    const whatsappShareText = [
      '📋 *CÓMPUTO DE PLAZO PREVENTIVO · E²FS*',
      '*Servicios Legales Fleites Serrano · Abogado Enrique Fleites*',
      params.materiaLabel ? `Trámite / Acto: *${params.materiaLabel}*` : '',
      `• Notificación / Inicio: ${formatHumanDateMX(params.fechaNotificacion)}`,
      `• Surte efectos: ${formatHumanDateMX(fechaSurteEfectos)}`,
      `• Día 1 del cómputo: ${formatHumanDateMX(fechaInicioComputo)}`,
      `• *FECHA LÍMITE (${diasTermino} días naturales): ${formatHumanDateMX(
        fechaVencimientoFatal
      )}*`,
      '',
      'Progreso y Mérida, Yucatán · Calculado en E²FS',
    ]
      .filter(Boolean)
      .join('\n');

    return {
      fechaNotificacion: params.fechaNotificacion,
      fechaSurteEfectos,
      fechaInicioComputo,
      fechaVencimientoFatal,
      diasTermino,
      tipoDias: params.tipoDias,
      regimenSurtimiento: params.regimenSurtimiento,
      diasComputados,
      diasInhabilesExcluidos: excluded,
      fundamentoLegal,
      resumenEjecutivo,
      whatsappShareText,
    };
  }

  // Días hábiles administrativos / registrales / legales en México
  const fechaNotifHabil = nextWorkingJudicialDay(params.fechaNotificacion, true, excluded);
  const fechaSurteEfectos =
    params.regimenSurtimiento === 'mismo_dia'
      ? fechaNotifHabil
      : nextWorkingJudicialDay(fechaNotifHabil, false, excluded);

  const fechaInicioComputo = nextWorkingJudicialDay(fechaSurteEfectos, false, excluded);

  const diasComputados: string[] = [];
  let cursor = fechaInicioComputo;
  while (diasComputados.length < diasTermino) {
    const reason = getMexicanJudicialHolidayReason(cursor);
    if (!reason) {
      diasComputados.push(cursor);
    } else if (!excluded.some((e) => e.fecha === cursor)) {
      excluded.push({ fecha: cursor, motivo: reason });
    }
    if (diasComputados.length < diasTermino) {
      cursor = addCalendarDays(cursor, 1);
    }
  }

  const fechaVencimientoFatal = diasComputados[diasComputados.length - 1];
  const fundamentoLegal =
    params.regimenSurtimiento === 'dia_siguiente'
      ? 'Regla general en días hábiles (surte efectos al día hábil siguiente; excluye sábados, domingos y días de descanso obligatorio del Art. 74 LFT y calendario oficial federal).'
      : 'Surte efectos el mismo día hábil (cómputo desde el día hábil siguiente, excluyendo fines de semana y días inhábiles oficiales del Art. 74 LFT y calendario oficial federal).';

  const resumenEjecutivo = `Fecha base: ${formatHumanDateMX(
    params.fechaNotificacion
  )} · Surte efectos: ${formatHumanDateMX(
    fechaSurteEfectos
  )} · Inicio: ${formatHumanDateMX(
    fechaInicioComputo
  )} · Fecha límite (${diasTermino} días hábiles): ${formatHumanDateMX(
    fechaVencimientoFatal
  )}.`;

  const whatsappShareText = [
    '📋 *CÓMPUTO DE PLAZO EN DÍAS HÁBILES · E²FS*',
    '*Servicios Legales Fleites Serrano · Abogado Enrique Fleites*',
    params.materiaLabel ? `Trámite / Gestión: *${params.materiaLabel}*` : '',
    `• Fecha de notificación o ingreso: ${formatHumanDateMX(params.fechaNotificacion)}`,
    `• Surte efectos: ${formatHumanDateMX(fechaSurteEfectos)}`,
    `• Día 1 del cómputo: ${formatHumanDateMX(fechaInicioComputo)}`,
    `• Días inhábiles descontados: ${excluded.length}`,
    `• 📌 *FECHA LÍMITE (${diasTermino} días hábiles): ${formatHumanDateMX(
      fechaVencimientoFatal
    )}*`,
    `Referencia: ${fundamentoLegal}`,
    '',
    'E²FS · Progreso y Mérida, Yucatán (Asesoría preventiva y gestión extrajudicial)',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    fechaNotificacion: params.fechaNotificacion,
    fechaSurteEfectos,
    fechaInicioComputo,
    fechaVencimientoFatal,
    diasTermino,
    tipoDias: params.tipoDias,
    regimenSurtimiento: params.regimenSurtimiento,
    diasComputados,
    diasInhabilesExcluidos: excluded,
    fundamentoLegal,
    resumenEjecutivo,
    whatsappShareText,
  };
}

/**
 * Ficha ejecutiva compartible por WhatsApp para el cliente (sin notas internas confidenciales).
 */
export function buildWhatsAppClientReport(params: {
  legalCase: LegalCase;
  client: Client | undefined;
  nextHearing: Hearing | undefined;
  pendingTasksCount: number;
  documentsCount: number;
}): string {
  const { legalCase, client, nextHearing, pendingTasksCount, documentsCount } = params;
  const lines = [
    '🏛️ *REPORTE EJECUTIVO DE EXPEDIENTE · E²FS*',
    '*Servicios Legales Fleites Serrano · Abogado Enrique Fleites*',
    '_Progreso y Mérida, Yucatán_',
    '────────────────────',
    `📁 *Folio Interno:* ${legalCase.numeroInterno}`,
    legalCase.expedienteJudicial
      ? `🗂️ *Referencia / Folio de Trámite:* ${legalCase.expedienteJudicial}`
      : '',
    `👤 *Titular:* ${client?.nombreCompleto ?? 'Cliente registrado'}`,
    `📌 *Asunto:* ${legalCase.caratula}`,
    `🏛️ *Área / Dependencia:* ${legalCase.materia}${
      legalCase.juzgado ? ` · ${legalCase.juzgado}` : ''
    }`,
    `🟢 *Estado del Trámite:* ${legalCase.estado}`,
    `👔 *Responsable:* ${legalCase.responsable}`,
    nextHearing
      ? `🗓️ *Próxima Cita / Comparecencia:* ${nextHearing.tipo} — ${formatHumanDateMX(
          nextHearing.fecha
        )} a las ${nextHearing.hora} hrs (${nextHearing.lugarModalidad})`
      : '🗓️ *Próxima Cita:* Sin citas programadas en los próximos 7 días',
    `📄 *Documentos integrados en carpeta:* ${documentsCount}`,
    `✅ *Gestiones en curso:* ${pendingTasksCount}`,
    '────────────────────',
    `Folio de verificación E²FS: ${legalCase.publicShareToken}`,
  ];
  return lines.filter(Boolean).join('\n');
}

/**
 * Generador RFC 5545 (.ics) para exportar citas o comparecencias al calendario móvil o corporativo.
 */
export function buildHearingICS(
  hearing: Hearing,
  legalCase?: LegalCase,
  client?: Client
): string {
  const dateCompact = hearing.fecha.replace(/-/g, '');
  const [hh = '09', mm = '00'] = hearing.hora.split(':');
  const startStr = `${dateCompact}T${hh}${mm}00`;
  const endHour = String(Math.min(23, Number(hh) + 1)).padStart(2, '0');
  const endStr = `${dateCompact}T${endHour}${mm}00`;
  const summary = `Gestión E²FS: ${hearing.tipo} — ${
    legalCase ? legalCase.numeroInterno : hearing.expedienteId
  }`;
  const description = [
    legalCase ? `Asunto: ${legalCase.caratula}` : '',
    client ? `Cliente: ${client.nombreCompleto}` : '',
    `Responsable: ${hearing.responsable}`,
    hearing.notas ? `Notas: ${hearing.notas}` : '',
    'E²FS · Servicios Legales Fleites Serrano (Progreso y Mérida, Yucatán)',
  ]
    .filter(Boolean)
    .join('\\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//E2FS Servicios Legales Fleites Serrano//YucatanSuite//ES',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${hearing.id}@fleitesserrano.mx`,
    `DTSTAMP:${dateCompact}T080000Z`,
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    `SUMMARY:${summary}`,
    `LOCATION:${hearing.lugarModalidad}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT24H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Recordatorio 24h antes de cita E²FS',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/**
 * Huella criptográfica SHA-256 en navegador para certificar integridad de documentos cargados.
 */
export async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const arrayBuffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest('SHA-256', arrayBuffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return '';
}
