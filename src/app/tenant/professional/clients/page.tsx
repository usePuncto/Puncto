'use client';

import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/lib/contexts/AuthContext';
import { useBusiness } from '@/lib/contexts/BusinessContext';
import { useProfessional } from '@/lib/contexts/ProfessionalContext';
import { useBookings } from '@/lib/queries/bookings';
import { useCreateCustomer, useCustomers } from '@/lib/queries/customers';
import { useTurmas, useUpdateTurma } from '@/lib/queries/turmas';
import { CustomerDetailModal } from '@/components/admin/CustomerDetailModal';
import { StudentEducationDetailModal } from '@/components/admin/StudentEducationDetailModal';
import { formatPhoneInput } from '@/lib/utils/phone';
import { formatCpfInput } from '@/lib/utils/cpf';
import { BRAZIL_UFS } from '@/lib/constants/brazilUfs';
import {
  STUDENT_MODALITY_OPTIONS,
  modalityBadgeClass,
  studentModalityLabel,
} from '@/lib/education/studentModality';
import { getBusinessRole } from '@/lib/permissions';
import type { Customer, StudentModality } from '@/types/booking';

const emptyForm = {
  firstName: '',
  lastName: '',
  phone: '',
  email: '',
  cpf: '',
  birthDate: '',
  profession: '',
  notes: '',
  modality: '' as '' | StudentModality,
  turmaId: '',
  address: {
    street: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
  },
};

export default function ProfessionalClientsPage() {
  const { business } = useBusiness();
  const { user, firebaseUser } = useAuth();
  const { professional } = useProfessional();
  const queryClient = useQueryClient();
  const isEducation = business?.industry === 'education';
  const businessId = business?.id ?? '';
  const role = user && businessId ? getBusinessRole(user, businessId) : null;
  const canManageStudentAccess = role === 'owner' || role === 'manager';
  const hideBilling = role === 'professional';

  const { data: bookings } = useBookings(businessId, {
    professionalId: !isEducation ? professional?.id : undefined,
  });
  const { data: turmas = [] } = useTurmas(isEducation ? businessId : '');
  const { data: customers = [], isLoading } = useCustomers(isEducation ? businessId : '');
  const createCustomer = useCreateCustomer(businessId);
  const updateTurma = useUpdateTurma(businessId);

  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [modalityFilter, setModalityFilter] = useState<'' | StudentModality | 'none'>('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [educationDetailCustomer, setEducationDetailCustomer] = useState<Customer | null>(null);
  const [accessLoadingId, setAccessLoadingId] = useState<string | null>(null);

  const teacherTurmas = useMemo(
    () =>
      isEducation && professional?.id
        ? turmas.filter((t) => t.professionalId === professional.id)
        : [],
    [isEducation, turmas, professional?.id],
  );

  const enrollableTurmas = useMemo(() => {
    return teacherTurmas.filter((t) => {
      if (t.isVip) return t.studentIds.length < 1;
      if (t.maxStudents && t.maxStudents > 0) return t.studentIds.length < t.maxStudents;
      return true;
    });
  }, [teacherTurmas]);

  const educationListTotal = useMemo(
    () => (isEducation ? customers.filter((c) => !c.isExperimentalStudent).length : customers.length),
    [customers, isEducation],
  );

  const filteredAndSorted = useMemo(() => {
    if (!isEducation) return [];
    const q = search.toLowerCase().trim();
    let list = customers.filter((c) => !c.isExperimentalStudent);
    if (q) {
      list = list.filter((c) => {
        const name = `${c.firstName} ${c.lastName}`.toLowerCase();
        const phone = (c.phone || '').replace(/\D/g, '');
        const email = (c.email || '').toLowerCase();
        const searchDigits = q.replace(/\D/g, '');
        const cpfDigits = (c.cpf || '').replace(/\D/g, '');
        return (
          name.includes(q) ||
          email.includes(q) ||
          (searchDigits.length >= 4 && phone.includes(searchDigits)) ||
          (searchDigits.length >= 4 && cpfDigits.includes(searchDigits))
        );
      });
    }
    if (modalityFilter) {
      list =
        modalityFilter === 'none'
          ? list.filter((c) => !c.modality)
          : list.filter((c) => c.modality === modalityFilter);
    }
    return [...list].sort((a, b) => {
      const an = `${a.firstName || ''} ${a.lastName || ''}`.trim().toLowerCase();
      const bn = `${b.firstName || ''} ${b.lastName || ''}`.trim().toLowerCase();
      return an.localeCompare(bn, 'pt-BR');
    });
  }, [customers, search, modalityFilter, isEducation]);

  const clients = useMemo(() => {
    if (!bookings) return [];
    const byKey = new Map<string, { name: string; phone?: string; email?: string; count: number }>();

    for (const b of bookings) {
      const first = b.customerData?.firstName || '';
      const last = b.customerData?.lastName || '';
      const name = `${first} ${last}`.trim() || 'Cliente';
      const key = (b.customerData?.phone || b.customerData?.email || name).toLowerCase();
      if (!key) continue;

      const existing = byKey.get(key);
      if (existing) {
        existing.count++;
      } else {
        byKey.set(key, {
          name,
          phone: b.customerData?.phone,
          email: b.customerData?.email,
          count: 1,
        });
      }
    }
    return Array.from(byKey.values());
  }, [bookings]);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formData.firstName.trim() || !formData.lastName.trim() || !formData.phone.trim()) {
      setError('Nome e telefone são obrigatórios');
      return;
    }

    const selectedTurma = formData.turmaId
      ? teacherTurmas.find((t) => t.id === formData.turmaId)
      : undefined;

    if (formData.turmaId && !selectedTurma) {
      setError('Turma inválida.');
      return;
    }

    if (selectedTurma) {
      if (selectedTurma.isVip && selectedTurma.studentIds.length >= 1) {
        setError('A aula VIP selecionada já possui um aluno.');
        return;
      }
      if (
        !selectedTurma.isVip &&
        selectedTurma.maxStudents &&
        selectedTurma.studentIds.length >= selectedTurma.maxStudents
      ) {
        setError('A turma selecionada atingiu o limite de alunos.');
        return;
      }
      if (selectedTurma.isVip && formData.modality && formData.modality !== 'vip') {
        setError('Para aula VIP, use a modalidade VIP (ou deixe em branco).');
        return;
      }
    }

    try {
      const created = await createCustomer.mutateAsync({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim() || undefined,
        cpf: formData.cpf.trim() || undefined,
        birthDate: formData.birthDate || undefined,
        profession: formData.profession.trim() || undefined,
        notes: formData.notes.trim() || undefined,
        ...(formData.modality ? { modality: formData.modality } : {}),
        address: formData.address,
      });

      if (selectedTurma) {
        const nextStudents = selectedTurma.isVip
          ? [created.id]
          : [...new Set([...selectedTurma.studentIds, created.id])];
        await updateTurma.mutateAsync({
          turmaId: selectedTurma.id,
          updates: { studentIds: nextStudents },
        });
      }

      setShowForm(false);
      setFormData(emptyForm);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar aluno');
    }
  };

  const handleCreateStudentAccess = async (customer: Customer) => {
    if (!firebaseUser || !businessId) return;
    setAccessLoadingId(customer.id);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/students/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          businessId,
          customerId: customer.id,
          email: customer.email,
          displayName: `${customer.firstName} ${customer.lastName}`.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao criar acesso');
      await queryClient.invalidateQueries({ queryKey: ['customers', businessId] });
      if (data.emailSent) {
        window.alert(
          data.resent
            ? `Instruções de acesso reenviadas para ${customer.email}. O aluno deve definir a senha pelo link do e-mail.`
            : `Convite enviado para ${customer.email}.\n\nO aluno receberá um e-mail para definir a senha. Peça para verificar a caixa de entrada e o spam.`,
        );
      } else {
        window.alert(
          `Acesso criado, mas o e-mail automático não foi enviado.\n\n${
            data.resetLink
              ? `Envie este link ao aluno para definir a senha:\n${data.resetLink}\n\n`
              : ''
          }${data.loginUrl ? `Login do aluno: ${data.loginUrl}\n\n` : ''}Configure o provedor de e-mail (ZeptoMail ou Resend) no servidor.`,
        );
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Erro ao criar acesso');
    } finally {
      setAccessLoadingId(null);
    }
  };

  if (!professional) {
    return (
      <div className="flex h-64 items-center justify-center">
        <p className="text-neutral-500">Carregando...</p>
      </div>
    );
  }

  if (isEducation) {
    if (isLoading) {
      return (
        <div className="flex h-64 items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-300 border-t-neutral-900" />
        </div>
      );
    }

    return (
      <div>
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-neutral-900">Alunos</h1>
            <p className="mt-2 text-neutral-600">Base de dados de alunos</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowForm(true);
              setError(null);
            }}
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            Cadastrar aluno
          </button>
        </div>

        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            placeholder="Buscar por nome, telefone, CPF ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
          />
          <select
            value={modalityFilter}
            onChange={(e) => setModalityFilter(e.target.value as '' | StudentModality | 'none')}
            className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Todas as modalidades</option>
            {STUDENT_MODALITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <option value="none">Sem modalidade</option>
          </select>
          {(search || modalityFilter) && (
            <span className="text-sm text-neutral-500">
              {filteredAndSorted.length} de {educationListTotal} alunos
            </span>
          )}
        </div>

        {showForm && (
          <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-6">
            <h2 className="mb-4 text-lg font-semibold text-neutral-900">Novo aluno</h2>
            <form onSubmit={handleCreateStudent} className="max-w-2xl space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="mb-1 block text-sm font-medium text-neutral-700">Nome *</label>
                  <input
                    type="text"
                    value={formData.firstName}
                    onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    placeholder="Nome"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-neutral-700">Sobrenome *</label>
                  <input
                    type="text"
                    value={formData.lastName}
                    onChange={(e) => setFormData({ ...formData, lastName: e.target.value })}
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    placeholder="Sobrenome"
                    required
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">Telefone *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={16}
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: formatPhoneInput(e.target.value) })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  placeholder="(00) 00000-0000"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">E-mail</label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  placeholder="email@exemplo.com"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">CPF</label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={14}
                  value={formData.cpf}
                  onChange={(e) => setFormData({ ...formData, cpf: formatCpfInput(e.target.value) })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  placeholder="000.000.000-00"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">
                  Data de nascimento
                </label>
                <input
                  type="date"
                  value={formData.birthDate}
                  onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">Profissão</label>
                <input
                  type="text"
                  value={formData.profession}
                  onChange={(e) => setFormData({ ...formData, profession: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  placeholder="Ex.: Engenheiro, estudante, autônomo..."
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">Modalidade</label>
                <select
                  value={formData.modality}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      modality: e.target.value as '' | StudentModality,
                    })
                  }
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                >
                  <option value="">Selecione...</option>
                  {STUDENT_MODALITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">
                  Vincular à turma (opcional)
                </label>
                <select
                  value={formData.turmaId}
                  onChange={(e) => setFormData({ ...formData, turmaId: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                >
                  <option value="">Nenhuma — só cadastrar</option>
                  {enrollableTurmas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {t.isVip ? ' (VIP)' : ''}
                    </option>
                  ))}
                </select>
                {teacherTurmas.length === 0 ? (
                  <p className="mt-1 text-xs text-amber-700">
                    Você ainda não tem turmas. Crie uma em Minhas turmas para vincular o aluno.
                  </p>
                ) : enrollableTurmas.length === 0 ? (
                  <p className="mt-1 text-xs text-amber-700">
                    Todas as suas turmas estão lotadas. Libere vaga ou crie outra turma.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-neutral-500">
                    Sem vínculo, o aluno fica cadastrado na escola normalmente.
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-neutral-700">Observações</label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  placeholder="Anotações sobre o aluno"
                  rows={2}
                />
              </div>
              <div className="space-y-4 border-t border-neutral-200 pt-4">
                <h3 className="text-sm font-semibold text-neutral-900">Endereço</h3>
                <div>
                  <label className="mb-1 block text-sm font-medium text-neutral-700">Rua</label>
                  <input
                    type="text"
                    value={formData.address.street}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, street: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    placeholder="Logradouro"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-neutral-700">Complemento</label>
                  <input
                    type="text"
                    value={formData.address.complement}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, complement: e.target.value },
                      })
                    }
                    className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    placeholder="Apto, bloco, referência..."
                  />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-neutral-700">Bairro</label>
                    <input
                      type="text"
                      value={formData.address.neighborhood}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          address: { ...formData.address, neighborhood: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-medium text-neutral-700">Cidade</label>
                    <input
                      type="text"
                      value={formData.address.city}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          address: { ...formData.address, city: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-sm font-medium text-neutral-700">Estado (UF)</label>
                  <select
                    value={formData.address.state}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        address: { ...formData.address, state: e.target.value },
                      })
                    }
                    className="w-full max-w-xs rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                  >
                    <option value="">Selecione...</option>
                    {BRAZIL_UFS.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={createCustomer.isPending || updateTurma.isPending}
                  className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {createCustomer.isPending || updateTurma.isPending ? 'Salvando...' : 'Cadastrar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForm(false);
                    setError(null);
                    setFormData(emptyForm);
                  }}
                  className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-neutral-200 bg-neutral-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                    Nome
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                    Contato
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                    Modalidade
                  </th>
                  <th className="px-6 py-3 text-right text-xs font-medium uppercase text-neutral-500">
                    Ações aluno
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredAndSorted.map((customer) => (
                  <tr
                    key={customer.id}
                    onClick={() => setSelectedCustomer(customer)}
                    className="cursor-pointer transition-colors hover:bg-neutral-50"
                  >
                    <td className="px-6 py-4 text-sm font-medium">
                      {customer.firstName} {customer.lastName}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <div>{customer.email || '-'}</div>
                      {customer.phone && <div className="text-neutral-500">{customer.phone}</div>}
                    </td>
                    <td className="px-6 py-4 text-sm">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${modalityBadgeClass(customer.modality)}`}
                      >
                        {studentModalityLabel(customer.modality)}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right text-sm">
                      <div className="flex justify-end gap-2">
                        {canManageStudentAccess &&
                          (customer.studentUserId || customer.studentAccessEnabled ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCreateStudentAccess(customer);
                              }}
                              disabled={
                                !customer.email ||
                                !customer.birthDate ||
                                accessLoadingId === customer.id
                              }
                              title="Reenviar instruções de acesso por e-mail"
                              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                            >
                              {accessLoadingId === customer.id ? 'Enviando...' : 'Reenviar acesso'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleCreateStudentAccess(customer);
                              }}
                              disabled={
                                !customer.email ||
                                !customer.birthDate ||
                                accessLoadingId === customer.id
                              }
                              title={
                                !customer.email
                                  ? 'Cadastre o e-mail do aluno'
                                  : !customer.birthDate
                                    ? 'Informe a data de nascimento (a senha inicial será DDMMAAAA)'
                                    : undefined
                              }
                              className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                            >
                              Acesso
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEducationDetailCustomer(customer);
                          }}
                          className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800"
                        >
                          Detalhes
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredAndSorted.length === 0 && (
              <div className="p-8 text-center text-neutral-500">
                {search || modalityFilter
                  ? 'Nenhum aluno encontrado com os filtros aplicados.'
                  : 'Nenhum aluno cadastrado. Clique em "Cadastrar aluno" para adicionar.'}
              </div>
            )}
          </div>
        </div>

        {educationDetailCustomer && businessId && (
          <StudentEducationDetailModal
            customer={educationDetailCustomer}
            businessId={businessId}
            onClose={() => setEducationDetailCustomer(null)}
            hideBilling={hideBilling}
          />
        )}

        {selectedCustomer && businessId && (
          <CustomerDetailModal
            customer={selectedCustomer}
            businessId={businessId}
            onClose={() => setSelectedCustomer(null)}
            isClinic={false}
            isEducation
            hideBilling={hideBilling}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-neutral-900">Meus clientes</h1>
        <p className="mt-1 text-neutral-600">Clientes que agendaram com você</p>
      </div>
      <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
        <table className="w-full">
          <thead className="border-b border-neutral-200 bg-neutral-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                Nome
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                Telefone
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium uppercase text-neutral-500">
                Agendamentos
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {clients.map((c) => (
              <tr key={c.phone || c.email || c.name} className="hover:bg-neutral-50">
                <td className="px-6 py-4 text-sm font-medium text-neutral-900">{c.name}</td>
                <td className="px-6 py-4 text-sm text-neutral-600">{c.phone || '—'}</td>
                <td className="px-6 py-4 text-sm text-neutral-600">{c.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {clients.length === 0 && (
          <div className="p-8 text-center text-neutral-500">Nenhum cliente encontrado</div>
        )}
      </div>
    </div>
  );
}
