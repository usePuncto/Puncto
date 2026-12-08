'use client';

import { EducationTurmasManager } from '@/components/education/EducationTurmasManager';
import { useBusiness } from '@/lib/contexts/BusinessContext';
import { useProfessional } from '@/lib/contexts/ProfessionalContext';

export default function ProfessionalTurmasPage() {
  const { business } = useBusiness();
  const { professional } = useProfessional();

  if (!professional) {
    return (
      <div className="flex h-64 items-center justify-center">
        <p className="text-neutral-500">Carregando...</p>
      </div>
    );
  }

  if (business?.industry !== 'education') {
    return (
      <div>
        <h1 className="text-2xl font-bold text-neutral-900">Turmas</h1>
        <p className="mt-2 text-neutral-600">Disponível apenas para o segmento Educação.</p>
      </div>
    );
  }

  if (!professional.id) {
    return (
      <div className="rounded-lg border border-dashed border-neutral-300 bg-neutral-50 p-8 text-center text-sm text-neutral-600">
        Perfil de professor não encontrado. Peça ao administrador para reenviar o convite.
      </div>
    );
  }

  return (
    <EducationTurmasManager
      lockedProfessionalId={professional.id}
      showAttendanceReport={false}
      allowAssignProfessor={false}
      allowDelete
      title="Minhas turmas"
      subtitleRegular="Crie e edite suas turmas em grupo e associe alunos cadastrados."
      subtitleVip="Crie e edite suas aulas individuais VIP."
      clearPath="/tenant/professional/turmas"
      attendanceHrefForTurma={(turmaId) => `/tenant/professional/attendance?t=${turmaId}`}
    />
  );
}
