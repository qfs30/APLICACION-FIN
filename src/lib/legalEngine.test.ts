import { describe, expect, it } from 'vitest';
import { getRoleLabel, isPrimaryAdminEmail, PRIMARY_ADMIN_EMAIL } from './authService';
import { createEmptyDatabase } from './firebaseBridge';
import {
  addCalendarDays,
  buildHearingICS,
  buildWhatsAppClientReport,
  calculateMexicanJudicialDeadline,
  computeMvpMetrics,
  getUpcomingHearings,
  isTaskOverdue,
  runCanonicalOverdueAudit,
  validateCase,
  validateClient,
  validateDocument,
  validateHearing,
  validateTask,
} from './legalEngine';
import type { FleiserDatabase } from '../types/legal';

/**
 * Fixture exclusivo para pruebas automatizadas (nunca se carga en la aplicación real).
 */
function buildTestOnlyBenchmarkDb(todayISO: string): FleiserDatabase {
  const clients = Array.from({ length: 22 }, (_, i) => ({
    id: `t-cli-${i + 1}`,
    nombreCompleto: `Cliente Prueba ${i + 1}`,
    documentoIdentificacion: `RFC-TEST-${i + 1}`,
    telefono: '+52 999 900 0000',
    email: `prueba${i + 1}@example.test`,
    domicilio: 'Yucatán, México',
    createdAt: todayISO,
    updatedAt: todayISO,
    createdBy: 'Test Runner',
  }));

  const cases = Array.from({ length: 32 }, (_, i) => ({
    id: `t-exp-${i + 1}`,
    clienteId: clients[i % clients.length].id,
    caratula: `Trámite Preventivo de Prueba ${i + 1}`,
    numeroInterno: `E2FS-2026-${String(i + 1).padStart(3, '0')}`,
    expedienteJudicial: `FOL-${i + 1}`,
    materia: 'Inmobiliario' as const,
    juzgado: 'Dependencia de Prueba',
    estado: 'Activo' as const,
    responsable: 'Lic. Eduardo Enrique Fleites Serrano',
    fechaAlta: todayISO,
    tiempoAltaSegundos: i < 30 ? 90 : 200,
    publicShareToken: `VERIF-TEST-${i + 1}`,
    createdAt: todayISO,
    updatedAt: todayISO,
    createdBy: 'Test Runner',
  }));

  const hearingOffsets = [0, 1, 2, 3, 5, 7, 10, 14, -2, -5, 1, 4, 6, 12, 18, 22];
  const hearings = hearingOffsets.map((offset, i) => ({
    id: `t-aud-${i + 1}`,
    expedienteId: cases[i % cases.length].id,
    tipo: `Cita de Prueba ${i + 1}`,
    fecha: addCalendarDays(todayISO, offset),
    hora: '10:00',
    lugarModalidad: 'Videollamada',
    responsable: 'Lic. Eduardo Enrique Fleites Serrano',
    revisadaAntesVencimiento: true,
    notas: '',
    createdAt: todayISO,
    updatedAt: todayISO,
    createdBy: 'Test Runner',
  }));

  const documents = Array.from({ length: 28 }, (_, i) => ({
    id: `t-doc-${i + 1}`,
    expedienteId: cases[i % cases.length].id,
    tipo: 'Contrato / Convenio' as const,
    fecha: todayISO,
    descripcion: `Documento de prueba ${i + 1}`,
    responsableCarga: 'Test Runner',
    nombreArchivo: `doc_${i + 1}.pdf`,
    tamanoBytes: 10240,
    sha256: 'a'.repeat(64),
    urlReferencia: '',
    createdAt: todayISO,
    updatedAt: todayISO,
    createdBy: 'Test Runner',
  }));

  const tasks = Array.from({ length: 44 }, (_, i) => ({
    id: `t-tsk-${i + 1}`,
    vinculoTipo: 'expediente' as const,
    vinculoId: cases[i % cases.length].id,
    titulo: `Tarea de prueba ${i + 1}`,
    responsable: 'Lic. Eduardo Enrique Fleites Serrano',
    fechaLimite: addCalendarDays(todayISO, i < 5 ? -(i + 1) : i % 10),
    estado: (i >= 26 ? 'Completada' : 'Pendiente') as 'Completada' | 'Pendiente',
    prioridad: 'Alta' as const,
    revisadaAntesVencimiento: true,
    createdAt: todayISO,
    updatedAt: todayISO,
    createdBy: 'Test Runner',
  }));

  return { clients, cases, hearings, documents, tasks };
}

describe('E²FS Servicios Legales Fleites Serrano — Criterios MVP, Cero Datos Falsos y Auth RBAC', () => {
  it('Base inicial limpia: la aplicación inicia con 0 registros ficticios', () => {
    const empty = createEmptyDatabase();
    expect(empty.clients).toHaveLength(0);
    expect(empty.cases).toHaveLength(0);
    expect(empty.hearings).toHaveLength(0);
    expect(empty.documents).toHaveLength(0);
    expect(empty.tasks).toHaveLength(0);
  });

  it('RBAC Admin: reconoce únicamente el correo oficial del titular como Administrador principal', () => {
    expect(isPrimaryAdminEmail(PRIMARY_ADMIN_EMAIL)).toBe(true);
    expect(isPrimaryAdminEmail('  ENRIQUESERRANO300594@GMAIL.COM  ')).toBe(true);
    expect(isPrimaryAdminEmail('otro@correo.com')).toBe(false);
    expect(getRoleLabel('admin')).toBe('Administrador');
    expect(getRoleLabel('abogado')).toBe('Abogado / Colaborador');
    expect(getRoleLabel('auxiliar')).toBe('Auxiliar Documental');
  });

  it('P1 Clientes: rechaza clientes sin nombre o sin ningún dato de contacto válido', () => {
    expect(
      validateClient({
        nombreCompleto: '',
        documentoIdentificacion: '',
        telefono: '+52 999 944 1201',
        email: '',
        domicilio: '',
      }).valid
    ).toBe(false);

    expect(
      validateClient({
        nombreCompleto: 'Cliente Sin Contacto',
        documentoIdentificacion: 'RFC123',
        telefono: '',
        email: '',
        domicilio: 'Mérida, Yucatán',
      }).valid
    ).toBe(false);

    expect(
      validateClient({
        nombreCompleto: 'Cliente Real Verificado',
        documentoIdentificacion: 'RFC-0001',
        telefono: '+52 969 935 4480',
        email: '',
        domicilio: 'Progreso, Yucatán',
      }).valid
    ).toBe(true);
  });

  it('P1/P2 Validaciones: impide guardar expedientes, citas, documentos y tareas incompletos', () => {
    expect(
      validateCase({
        clienteId: '',
        caratula: 'Abc',
        numeroInterno: '',
        estado: 'Activo',
        responsable: '',
        fechaAlta: 'invalida',
        materia: 'Inmobiliario',
      }).valid
    ).toBe(false);

    expect(
      validateHearing({
        expedienteId: 'exp-001',
        tipo: 'Cita en Notaría Pública',
        fecha: '2026-12-20',
        hora: '10:30',
        lugarModalidad: 'Mérida, Yucatán',
        responsable: 'Lic. Eduardo Enrique Fleites Serrano',
      }).valid
    ).toBe(true);

    expect(
      validateDocument({
        expedienteId: '',
        tipo: '',
        fecha: '',
        descripcion: 'abc',
        responsableCarga: '',
      }).valid
    ).toBe(false);

    expect(
      validateTask({
        vinculoTipo: 'expediente',
        vinculoId: 'exp-001',
        titulo: 'Seguimiento catastral',
        responsable: 'Lic. Eduardo Enrique Fleites Serrano',
        fechaLimite: '2026-12-18',
        estado: 'Pendiente',
        prioridad: 'Alta',
      }).valid
    ).toBe(true);
  });

  it('P1 Citas y Comparecencias: filtra exactamente las citas dentro de los próximos 7 días', () => {
    const db = buildTestOnlyBenchmarkDb('2026-12-16');
    const alerts = getUpcomingHearings(db.hearings, '2026-12-16', 7);
    expect(alerts.length).toBeGreaterThanOrEqual(5);
    for (const item of alerts) {
      expect(item.hearing.fecha >= '2026-12-16').toBe(true);
      expect(item.hearing.fecha <= '2026-12-23').toBe(true);
      expect(item.daysUntil).toBeGreaterThanOrEqual(0);
      expect(item.daysUntil).toBeLessThanOrEqual(7);
    }
  });

  it('P2 Tareas Vencidas: cumple 10 de 10 casos canónicos de prueba', () => {
    const audit = runCanonicalOverdueAudit('2026-12-16');
    expect(audit.passed).toBe(10);
    expect(audit.total).toBe(10);
    expect(audit.allMatched).toBe(true);

    expect(isTaskOverdue({ fechaLimite: '2026-12-15', estado: 'Pendiente' }, '2026-12-16')).toBe(
      true
    );
    expect(isTaskOverdue({ fechaLimite: '2026-12-15', estado: 'Completada' }, '2026-12-16')).toBe(
      false
    );
  });

  it('Benchmark MVP: valida carga mínima (20 cli, 30 exp, 15 citas, 25 doc, 40 tar) y metas >=80% / >=90%', () => {
    const db = buildTestOnlyBenchmarkDb('2026-12-16');
    const metrics = computeMvpMetrics(db, '2026-12-16');

    expect(metrics.loadBenchmarkMet).toBe(true);
    expect(metrics.intakeGoalMet).toBe(true);
    expect(metrics.complianceGoalMet).toBe(true);
  });

  it('Calculadora de Plazos México/Yucatán: descuenta fines de semana y 25 de diciembre', () => {
    const res = calculateMexicanJudicialDeadline({
      fechaNotificacion: '2026-12-23',
      diasTermino: 3,
      regimenSurtimiento: 'dia_siguiente',
      tipoDias: 'habiles_judiciales',
      materiaLabel: 'Prevención Administrativa / Registral INSEJUPY',
    });

    expect(res.fechaSurteEfectos).toBe('2026-12-24');
    expect(res.fechaInicioComputo).toBe('2026-12-28');
    expect(res.fechaVencimientoFatal).toBe('2026-12-30');
    expect(res.diasInhabilesExcluidos.some((d) => d.fecha === '2026-12-25')).toBe(true);
    expect(res.whatsappShareText).toContain('Servicios Legales Fleites Serrano');
    expect(res.whatsappShareText).toContain('E²FS');
  });

  it('Generadores Virales: construye reporte ejecutivo WhatsApp E²FS e invitación .ics', () => {
    const db = buildTestOnlyBenchmarkDb('2026-12-16');
    const exp = db.cases[0];
    const cli = db.clients[0];
    const aud = db.hearings[0];

    const report = buildWhatsAppClientReport({
      legalCase: exp,
      client: cli,
      nextHearing: aud,
      pendingTasksCount: 2,
      documentsCount: 4,
    });
    expect(report).toContain(exp.numeroInterno);
    expect(report).toContain('E²FS');

    const ics = buildHearingICS(aud, exp, cli);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
  });
});
