'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import { format, startOfMonth } from 'date-fns';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useBusiness } from '@/lib/contexts/BusinessContext';
import { useProfessional } from '@/lib/contexts/ProfessionalContext';
import { useAttendanceRollCallsRange } from '@/lib/queries/attendance';
import { useCustomers } from '@/lib/queries/customers';
import { useTurmas } from '@/lib/queries/turmas';
import { NotificationsPreview } from '@/components/notifications/NotificationsPreview';
import { isBirthdayToday } from '@/lib/utils/birthdays';
import type { Customer } from '@/types/booking';
import { SCHEDULING_NOTIFICATION_EVENT_TYPES } from '@/types/notifications';

function birthMonthDay(birthDate?: string): { month: number; day: number } | null {
  if (!birthDate) return null;
  const dt = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return null;
  return { month: dt.getMonth(), day: dt.getDate() };
}

function birthdaysThisMonthSorted(
  customers: Customer[],
  ref: Date,
): { customer: Customer; day: number }[] {
  const m = ref.getMonth();
  const out: { customer: Customer; day: number }[] = [];
  for (const c of customers) {
    const md = birthMonthDay(c.birthDate);
    if (!md || md.month !== m) continue;
    out.push({ customer: c, day: md.day });
  }
  return out.sort((a, b) => a.day - b.day);
}

export default function ProfessionalEducationDashboardPage() {
  const { business } = useBusiness();
  const { user } = useAuth();
  const { professional } = useProfessional();
  const t = useTranslations('dashboard');

  const isEducation = business?.industry === 'education';
  const businessId = isEducation ? (business?.id ?? '') : '';

  const { data: customers = [], isLoading: customersLoading } = useCustomers(businessId);
  const { data: turmas = [], isLoading: turmasLoading } = useTurmas(businessId);

  const refDate = new Date();
  const monthStartStr = format(startOfMonth(refDate), 'yyyy-MM-dd');
  const todayStr = format(refDate, 'yyyy-MM-dd');
  const todayDay = refDate.getDate();

  const { data: attendanceMonth = [], isLoading: attendanceMonthLoading } =
    useAttendanceRollCallsRange(businessId, monthStartStr, todayStr, !!businessId);

  // Sempre relativo ao professor logado (turmas vinculadas a ele).
  const scopedTurmas = useMemo(() => {
    if (!professional?.id) return [];
    return turmas.filter((turma) => turma.professionalId === professional.id);
  }, [turmas, professional?.id]);

  const scopedStudentIds = useMemo(() => {
    const ids = new Set<string>();
    for (const turma of scopedTurmas) {
      for (const studentId of turma.studentIds) ids.add(studentId);
    }
    return ids;
  }, [scopedTurmas]);

  const scopedStudents = useMemo(
    () => customers.filter((customer) => scopedStudentIds.has(customer.id)),
    [customers, scopedStudentIds],
  );

  const scopedTurmaIds = useMemo(
    () => new Set(scopedTurmas.map((turma) => turma.id)),
    [scopedTurmas],
  );

  const monthAttendancePct = useMemo(() => {
    const rows = attendanceMonth.filter((row) => scopedTurmaIds.has(row.turmaId));
    if (!rows.length) return null;
    let present = 0;
    for (const row of rows) {
      if (row.status === 'present') present += 1;
    }
    return Math.round((present / rows.length) * 100);
  }, [attendanceMonth, scopedTurmaIds]);

  if (!isEducation) {
    return (
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Dashboard</h1>
        <p className="mt-2 text-neutral-600">Disponível apenas para o segmento Educação.</p>
      </div>
    );
  }

  if (!professional) {
    return (
      <div className="flex h-64 items-center justify-center">
        <p className="text-neutral-500">
          Perfil de professor não encontrado. Peça ao administrador para reenviar o convite.
        </p>
      </div>
    );
  }

  const isLoading = customersLoading || turmasLoading || attendanceMonthLoading;
  if (isLoading && scopedStudents.length === 0 && scopedTurmas.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-300 border-t-neutral-900" />
      </div>
    );
  }

  const stats = [
    {
      label: t('statStudents'),
      value: scopedStudents.length,
      href: '/tenant/professional/clients',
      icon: '👤',
    },
    {
      label: t('statClasses'),
      value: scopedTurmas.length,
      href: '/tenant/professional/turmas',
      icon: '🎓',
    },
    {
      label: t('statMonthAttendance'),
      value: monthAttendancePct === null ? t('attendanceNoData') : `${monthAttendancePct}%`,
      href: '/tenant/professional/attendance',
      icon: '📝',
    },
  ];

  const birthdayStudents = scopedStudents.filter((student) => isBirthdayToday(student.birthDate));
  const monthBirthdays = birthdaysThisMonthSorted(scopedStudents, refDate);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-neutral-900">{t('title')}</h1>
        <p className="mt-2 text-neutral-600">
          Resumo das suas turmas, alunos e presença neste mês.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => (
          <Link
            key={stat.label}
            href={stat.href}
            className="rounded-lg border border-neutral-200 bg-white p-6 transition-shadow hover:shadow-md"
          >
            <div className="flex items-center gap-3">
              <span className="text-2xl">{stat.icon}</span>
              <div>
                <p className="text-sm text-neutral-600">{stat.label}</p>
                <p className="text-2xl font-bold text-neutral-900">{stat.value}</p>
              </div>
            </div>
          </Link>
        ))}
      </div>

      <p className="mt-4 text-sm text-neutral-600">
        Solicitações de reposição de faltas aparecem em{' '}
        <Link
          href="/tenant/professional/attendance"
          className="font-medium text-neutral-900 underline hover:text-neutral-700"
        >
          Lista de chamada
        </Link>
        .
      </p>

      <div className="mt-6 rounded-lg border border-neutral-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-neutral-900">{t('birthdaysMonthTitle')}</h2>
        {birthdayStudents.length > 0 && (
          <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t('birthdaysTodayLead', {
              count: birthdayStudents.length,
              date: format(refDate, 'dd/MM'),
            })}
          </p>
        )}
        {monthBirthdays.length === 0 ? (
          <p className="mt-2 text-sm text-neutral-600">{t('birthdaysEmpty')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-neutral-100">
            {monthBirthdays.map(({ customer, day }) => {
              const name = `${customer.firstName || ''} ${customer.lastName || ''}`.trim() || '—';
              let when: string;
              if (day === todayDay) when = t('birthdayToday');
              else if (day < todayDay) when = t('birthdayPassed');
              else when = t('birthdayInDays', { days: day - todayDay });

              return (
                <li
                  key={customer.id}
                  className="flex items-center justify-between gap-3 py-2 text-sm first:pt-0"
                >
                  <span className="text-neutral-900">{name}</span>
                  <span className="shrink-0 text-neutral-500">
                    {String(day).padStart(2, '0')}/{String(refDate.getMonth() + 1).padStart(2, '0')} ·{' '}
                    {when}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {business?.id && user?.id && (
        <div className="mt-6">
          <NotificationsPreview
            businessId={business.id}
            recipientUserId={user.id}
            href="/tenant/professional/notifications"
            limit={5}
            includeEventTypes={SCHEDULING_NOTIFICATION_EVENT_TYPES}
          />
        </div>
      )}
    </div>
  );
}
