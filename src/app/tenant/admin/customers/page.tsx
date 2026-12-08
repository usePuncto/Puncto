'use client';

import { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { useBusiness } from '@/lib/contexts/BusinessContext';
import { useAuth } from '@/lib/contexts/AuthContext';
import { ensureStudentTuitionSubscription } from '@/lib/student/ensureTuitionSubscription';
import { useCustomers, useCreateCustomer } from '@/lib/queries/customers';
import { useTuitionTypes } from '@/lib/queries/tuitionTypes';
import { Customer } from '@/types/booking';
import { CustomerDetailModal } from '@/components/admin/CustomerDetailModal';
import { StudentEducationDetailModal } from '@/components/admin/StudentEducationDetailModal';
import { AnamnesisFormsSection } from '@/components/admin/AnamnesisFormsSection';
import { formatPhoneInput } from '@/lib/utils/phone';
import { formatCpfInput } from '@/lib/utils/cpf';
import { BRAZIL_UFS } from '@/lib/constants/brazilUfs';
import { STUDENT_MODALITY_OPTIONS, modalityBadgeClass, studentModalityLabel } from '@/lib/education/studentModality';
import type { StudentModality } from '@/types/booking';

export default function AdminCustomersPage() {
  const { business } = useBusiness();
  const queryClient = useQueryClient();
  const { firebaseUser } = useAuth();
  const isClinic = business?.industry === 'clinic';
  const isEducation = business?.industry === 'education';
  const { data: customers = [], isLoading } = useCustomers(business.id);
  const createCustomer = useCreateCustomer(business.id);
  const { data: tuitionTypes = [] } = useTuitionTypes(business.id, isEducation);
  const [activeSection, setActiveSection] = useState<'patients' | 'anamnese'>('patients');
  const [showForm, setShowForm] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'recent' | 'spent' | 'bookings'>('name');
  const [modalityFilter, setModalityFilter] = useState<'' | StudentModality | 'none'>('');
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    email: '',
    cpf: '',
    birthDate: '',
    profession: '',
    notes: '',
    tuitionTypeId: '',
    modality: '' as '' | StudentModality,
    address: {
      street: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
    },
  });
  const [error, setError] = useState<string | null>(null);
  const [accessLoadingId, setAccessLoadingId] = useState<string | null>(null);
  const [educationDetailCustomer, setEducationDetailCustomer] = useState<Customer | null>(null);

  const patientsLabel = isClinic ? 'Pacientes' : isEducation ? 'Alunos' : 'Clientes';
  const registerLabel = isClinic
    ? 'Cadastrar paciente'
    : isEducation
      ? 'Cadastrar aluno'
      : 'Cadastrar cliente';
  const newPatientLabel = isClinic ? 'Novo paciente' : isEducation ? 'Novo aluno' : 'Novo cliente';
  const notesPlaceholder = isClinic
    ? 'Anotações sobre o paciente'
    : isEducation
      ? 'Anotações sobre o aluno'
      : 'Anotações sobre o cliente';
  const emptySearch = isClinic
    ? 'Nenhum paciente encontrado com os filtros aplicados.'
    : isEducation
      ? 'Nenhum aluno encontrado com os filtros aplicados.'
      : 'Nenhum cliente encontrado com os filtros aplicados.';
  const emptyList = isClinic
    ? 'Nenhum paciente cadastrado. Clique em "Cadastrar paciente" para adicionar.'
    : isEducation
      ? 'Nenhum aluno cadastrado. Clique em "Cadastrar aluno" para adicionar.'
      : 'Nenhum cliente cadastrado. Clique em "Cadastrar cliente" para adicionar.';
  const errorCreate = isClinic
    ? 'Erro ao cadastrar paciente'
    : isEducation
      ? 'Erro ao cadastrar aluno'
      : 'Erro ao cadastrar cliente';

  const searchParams = useSearchParams();
  const customerIdFromUrl = searchParams?.get('customerId') ?? null;
  useEffect(() => {
    if (customerIdFromUrl && customers.length > 0) {
      const c = customers.find((x) => x.id === customerIdFromUrl);
      if (c) setSelectedCustomer(c);
    }
  }, [customerIdFromUrl, customers]);

  const filteredAndSorted = useMemo(() => {
    const q = search.toLowerCase().trim();
    let list = isEducation ? customers.filter((c) => !c.isExperimentalStudent) : customers;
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
    if (isEducation && modalityFilter) {
      list =
        modalityFilter === 'none'
          ? list.filter((c) => !c.modality)
          : list.filter((c) => c.modality === modalityFilter);
    }
    const effectiveSort = isEducation ? 'name' : sortBy;
    return [...list].sort((a, b) => {
      switch (effectiveSort) {
        case 'name': {
          const na = `${a.firstName} ${a.lastName}`.toLowerCase();
          const nb = `${b.firstName} ${b.lastName}`.toLowerCase();
          return na.localeCompare(nb);
        }
        case 'recent': {
          const aDate = a.lastBookingAt || a.createdAt;
          const bDate = b.lastBookingAt || b.createdAt;
          const ta = aDate ? new Date(aDate as Date).getTime() : 0;
          const tb = bDate ? new Date(bDate as Date).getTime() : 0;
          return tb - ta;
        }
        case 'spent':
          return (b.totalSpent || 0) - (a.totalSpent || 0);
        case 'bookings':
          return (b.totalBookings || 0) - (a.totalBookings || 0);
        default:
          return 0;
      }
    });
  }, [customers, search, sortBy, modalityFilter, isEducation]);

  const educationListTotal = useMemo(
    () => (isEducation ? customers.filter((c) => !c.isExperimentalStudent).length : customers.length),
    [customers, isEducation],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!formData.firstName.trim() || !formData.lastName.trim() || !formData.phone.trim()) {
      setError('Nome e telefone são obrigatórios');
      return;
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
        ...(isEducation && formData.tuitionTypeId ? { tuitionTypeId: formData.tuitionTypeId } : {}),
        ...(isEducation && formData.modality ? { modality: formData.modality } : {}),
        address: formData.address,
      });

      if (
        isEducation &&
        created.tuitionTypeId &&
        typeof created.email === 'string' &&
        created.email.trim() &&
        firebaseUser
      ) {
        const tuitionResult = await ensureStudentTuitionSubscription(() => firebaseUser.getIdToken(), {
          businessId: business.id,
          customerId: created.id,
        });
        if (tuitionResult.ok && tuitionResult.created) {
          await queryClient.invalidateQueries({ queryKey: ['studentSubscriptions', 'admin', business.id] });
        } else if (!tuitionResult.ok) {
          window.alert(
            `Aluno cadastrado. Não foi possível preparar a mensalidade no portal:\n\n${tuitionResult.error}\n\nConfira o valor (R$) no tipo em Pagamentos e o Stripe.`,
          );
        }
      }

      setShowForm(false);
      setFormData({
        firstName: '',
        lastName: '',
        phone: '',
        email: '',
        cpf: '',
        birthDate: '',
        profession: '',
        notes: '',
        tuitionTypeId: '',
        modality: '',
        address: { street: '', complement: '', neighborhood: '', city: '', state: '' },
      });
    } catch (err: any) {
      setError(err.message || errorCreate);
    }
  };

  const handleCreateStudentAccess = async (customer: Customer) => {
    if (!firebaseUser) return;
    setAccessLoadingId(customer.id);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/students/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          businessId: business.id,
          customerId: customer.id,
          email: customer.email,
          displayName: `${customer.firstName} ${customer.lastName}`.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao criar acesso');
      await queryClient.invalidateQueries({ queryKey: ['customers', business.id] });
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
    } catch (err: any) {
      alert(err?.message || 'Erro ao criar acesso');
    } finally {
      setAccessLoadingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-neutral-300 border-t-neutral-900"></div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-neutral-900">{patientsLabel}</h1>
          <p className="text-neutral-600 mt-2">
            {isClinic
              ? 'Base de dados de pacientes e prontuários'
              : isEducation
                ? 'Base de dados de alunos'
                : 'Base de dados de clientes'}
          </p>
        </div>
        {activeSection === 'patients' && (
          <button
            onClick={() => setShowForm(true)}
            className="rounded-xl bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800"
          >
            {registerLabel}
          </button>
        )}
      </div>

      {isClinic && (
        <div className="mb-6 flex gap-1 border-b border-neutral-200">
          <button
            type="button"
            onClick={() => setActiveSection('patients')}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              activeSection === 'patients'
                ? 'border-neutral-900 text-neutral-900'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Pacientes
          </button>
          <button
            type="button"
            onClick={() => setActiveSection('anamnese')}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${
              activeSection === 'anamnese'
                ? 'border-neutral-900 text-neutral-900'
                : 'border-transparent text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Anamnese
          </button>
        </div>
      )}

      {activeSection === 'anamnese' && isClinic && (
        <AnamnesisFormsSection businessId={business.id} />
      )}

      {activeSection === 'patients' && (
        <>
      {/* Filters */}
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <input
          type="text"
          placeholder="Buscar por nome, telefone, CPF ou e-mail..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
        />
        <select
          value={isEducation ? modalityFilter : sortBy}
          onChange={(e) => {
            if (isEducation) {
              setModalityFilter(e.target.value as '' | StudentModality | 'none');
            } else {
              setSortBy(e.target.value as typeof sortBy);
            }
          }}
          className="rounded-lg border border-neutral-300 px-3 py-2 text-sm"
        >
          {isEducation ? (
            <>
              <option value="">Todas as modalidades</option>
              {STUDENT_MODALITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
              <option value="none">Sem modalidade</option>
            </>
          ) : (
            <>
              <option value="name">Nome (A–Z)</option>
              <option value="recent">Mais recentes primeiro</option>
              <option value="spent">Maior gasto</option>
              <option value="bookings">Mais agendamentos</option>
            </>
          )}
        </select>
        {(search || (isEducation && modalityFilter)) && (
          <span className="text-sm text-neutral-500">
            {filteredAndSorted.length} de {isEducation ? educationListTotal : customers.length}{' '}
            {patientsLabel.toLowerCase()}
          </span>
        )}
      </div>

      {showForm && (
        <div className="mb-6 rounded-xl border border-neutral-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-neutral-900 mb-4">{newPatientLabel}</h2>
          <form onSubmit={handleSubmit} className="space-y-4 max-w-2xl">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Nome *</label>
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
                <label className="block text-sm font-medium text-neutral-700 mb-1">Sobrenome *</label>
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
              <label className="block text-sm font-medium text-neutral-700 mb-1">Telefone *</label>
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
              <label className="block text-sm font-medium text-neutral-700 mb-1">E-mail</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                placeholder="email@exemplo.com"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">CPF</label>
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
              <label className="block text-sm font-medium text-neutral-700 mb-1">Data de nascimento</label>
              <input
                type="date"
                value={formData.birthDate}
                onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Profissão</label>
              <input
                type="text"
                value={formData.profession}
                onChange={(e) => setFormData({ ...formData, profession: e.target.value })}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                placeholder="Ex.: Engenheiro, estudante, autônomo..."
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-neutral-700 mb-1">Observações</label>
              <textarea
                value={formData.notes}
                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                placeholder={notesPlaceholder}
                rows={2}
              />
            </div>
            <div className="border-t border-neutral-200 pt-4 space-y-4">
              <h3 className="text-sm font-semibold text-neutral-900">Endereço</h3>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Rua</label>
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
                <label className="block text-sm font-medium text-neutral-700 mb-1">Complemento</label>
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Bairro</label>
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
                  <label className="block text-sm font-medium text-neutral-700 mb-1">Cidade</label>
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
                <label className="block text-sm font-medium text-neutral-700 mb-1">Estado (UF)</label>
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
            {isEducation && (
              <>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-1">Modalidade</label>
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
                <label className="block text-sm font-medium text-neutral-700 mb-1">Tipo de mensalidade</label>
                <select
                  value={formData.tuitionTypeId}
                  onChange={(e) => setFormData({ ...formData, tuitionTypeId: e.target.value })}
                  className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-900 focus:outline-none focus:ring-1 focus:ring-neutral-900"
                >
                  <option value="">Nenhum</option>
                  {tuitionTypes.map((tt) => (
                    <option key={tt.id} value={tt.id}>
                      {tt.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-neutral-500">
                  Com e-mail e valor sugerido no tipo (Pagamentos), a mensalidade é preparada no portal ao cadastrar.
                </p>
              </div>
              </>
            )}
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={createCustomer.isPending}
                className="rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-50"
              >
                {createCustomer.isPending ? 'Salvando...' : 'Cadastrar'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setError(null);
                }}
                className="rounded-lg border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="rounded-lg border border-neutral-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-neutral-50 border-b border-neutral-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Nome</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Contato</th>
                {isEducation && (
                  <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Modalidade</th>
                )}
                {!isEducation && (
                  <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Agendamentos</th>
                )}
                {!isEducation && (
                  <th className="px-6 py-3 text-left text-xs font-medium text-neutral-500 uppercase">Total Gasto</th>
                )}
                {isEducation && (
                  <th className="px-6 py-3 text-right text-xs font-medium text-neutral-500 uppercase">Ações aluno</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {filteredAndSorted.map((customer) => (
                <tr
                  key={customer.id}
                  onClick={() => setSelectedCustomer(customer)}
                  className="cursor-pointer hover:bg-neutral-50 transition-colors"
                >
                  <td className="px-6 py-4 text-sm font-medium">
                    {customer.firstName} {customer.lastName}
                  </td>
                  <td className="px-6 py-4 text-sm">
                    <div>{customer.email || '-'}</div>
                    {customer.phone && <div className="text-neutral-500">{customer.phone}</div>}
                  </td>
                  {isEducation && (
                    <td className="px-6 py-4 text-sm">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${modalityBadgeClass(customer.modality)}`}
                      >
                        {studentModalityLabel(customer.modality)}
                      </span>
                    </td>
                  )}
                  {!isEducation && <td className="px-6 py-4 text-sm">{customer.totalBookings}</td>}
                  {!isEducation && (
                    <td className="px-6 py-4 text-sm font-medium">
                      {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((customer.totalSpent || 0) / 100)}
                    </td>
                  )}
                  {isEducation && (
                    <td className="px-6 py-4 text-right text-sm">
                      <div className="flex justify-end gap-2">
                        {customer.studentUserId || customer.studentAccessEnabled ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCreateStudentAccess(customer);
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
                              handleCreateStudentAccess(customer);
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
                        )}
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
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {filteredAndSorted.length === 0 && (
            <div className="p-8 text-center text-neutral-500">
              {search ? emptySearch : emptyList}
            </div>
          )}
        </div>
      </div>

      {educationDetailCustomer && (
        <StudentEducationDetailModal
          customer={educationDetailCustomer}
          businessId={business.id}
          onClose={() => setEducationDetailCustomer(null)}
        />
      )}

      {selectedCustomer && business && (
        <CustomerDetailModal
          customer={selectedCustomer}
          businessId={business.id}
          onClose={() => setSelectedCustomer(null)}
          isClinic={isClinic}
          isEducation={isEducation}
        />
      )}
        </>
      )}
    </div>
  );
}
