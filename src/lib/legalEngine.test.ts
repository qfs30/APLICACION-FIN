import { describe, expect, it } from 'vitest';
import { buildSeedDatabase } from '../data/seedDataset';
import {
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

describe('FLEISER LegalTech MVP — Criterios de Aceptación y Motor Jurídico', () => {
  it('P1 Clientes: rechaza clientes sin nombre o sin ningún dato de contacto válido', () => {
    expect(
      validateClient({
        nombreCompleto: '',
        documentoIdentificacion: '',
        telefono: '+52 55 5281 4401',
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
        domicilio: 'CDMX',
      }).valid
    ).toBe(false);

    expect(
      validateClient({
        nombreCompleto: 'Grupo Jurídico Valido S.A. de C.V.',
        documentoIdentificacion: 'RFC: GJV200101AA1',
        telefono: '+52 55 5281 4401',
        email: '',
        domicilio: 'Reforma 296, CDMX',
      }).valid
    ).toBe(true);

    expect(
      validateClient({
        nombreCompleto: 'Persona Con Email',
        documentoIdentificacion: '',
        telefono: '',
        email: 'contacto@fleiser.mx',
        domicilio: '',
      }).valid
    ).toBe(true);
  });

  it('P1/P2 Validaciones: impide guardar expedientes, audiencias, documentos y tareas incompletos', () => {
    expect(
      validateCase({
        clienteId: '',
        caratula: 'Corto',
        numeroInterno: '',
        estado: 'Activo',
        responsable: '',
        fechaAlta: 'invalida',
        materia: 'Civil',
      }).valid
    ).toBe(false);

    expect(
      validateHearing({
        expedienteId: 'exp-001',
        tipo: 'Audiencia Constitucional',
        fecha: '2026-12-20',
        hora: '10:30',
        lugarModalidad: 'Juzgado 6° de Distrito CDMX',
        responsable: 'Lic. Enrique Fleites Serrano',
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
        titulo: 'Presentar promoción de término',
        responsable: 'Aux. Sofía Herrera Guzmán',
        fechaLimite: '2026-12-18',
        estado: 'Pendiente',
        prioridad: 'Alta',
      }).valid
    ).toBe(true);
  });

  it('P1 Audiencias: filtra exactamente las audiencias dentro de los próximos 7 días', () => {
    const db = buildSeedDatabase('2026-12-16');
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

  it('Benchmark MVP: supera carga mínima (20 cli, 30 exp, 15 aud, 25 doc, 40 tar) y metas >=80% / >=90%', () => {
    const db = buildSeedDatabase('2026-12-16');
    const metrics = computeMvpMetrics(db, '2026-12-16');

    expect(metrics.totalClients).toBeGreaterThanOrEqual(20);
    expect(metrics.totalCases).toBeGreaterThanOrEqual(30);
    expect(metrics.totalHearings).toBeGreaterThanOrEqual(15);
    expect(metrics.totalDocuments).toBeGreaterThanOrEqual(25);
    expect(metrics.totalTasks).toBeGreaterThanOrEqual(40);
    expect(metrics.loadBenchmarkMet).toBe(true);
    expect(metrics.intakeGoalMet).toBe(true);
    expect(metrics.complianceGoalMet).toBe(true);
  });

  it('Calculadora Procesal Mexicana: descuenta fines de semana y el 25 de diciembre (Art. 19 Ley de Amparo)', () => {
    // Notificación miércoles 2026-12-23, término de 3 días hábiles, surte efectos al día siguiente (jueves 24).
    // Viernes 25 dic es inhábil oficial (Navidad), sáb 26 y dom 27 inhábiles.
    // Días computados: lunes 28, martes 29 y miércoles 30 de diciembre de 2026.
    const res = calculateMexicanJudicialDeadline({
      fechaNotificacion: '2026-12-23',
      diasTermino: 3,
      regimenSurtimiento: 'dia_siguiente',
      tipoDias: 'habiles_judiciales',
      materiaLabel: 'Desahogo de Vista en Amparo',
    });

    expect(res.fechaSurteEfectos).toBe('2026-12-24');
    expect(res.fechaInicioComputo).toBe('2026-12-28');
    expect(res.fechaVencimientoFatal).toBe('2026-12-30');
    expect(res.diasInhabilesExcluidos.some((d) => d.fecha === '2026-12-25')).toBe(true);
    expect(res.whatsappShareText).toContain('FLEISER');
  });

  it('Generadores Virales: construye reporte ejecutivo WhatsApp e invitación .ics', () => {
    const db = buildSeedDatabase('2026-12-16');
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
    expect(report).toContain('FLEISER');

    const ics = buildHearingICS(aud, exp, cli);
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('BEGIN:VEVENT');
  });
});
