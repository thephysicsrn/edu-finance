"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ClipboardList,
  Plus,
  Printer,
  UserPlus,
  Users,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  Loader2,
  BookOpen,
} from "lucide-react";
import { createNonFinancialEnrollmentAction } from "../actions/non-financial-enrollment.actions";
import { createClassAction } from "../actions/class.actions";

export interface NonFinancialClassItem {
  id: string;
  name: string;
  shift: string;
  room: string | null;
  capacity: number;
  course: {
    id: string;
    name: string;
    basePrice: string;
  };
  enrollments: {
    id: string;
    enrollmentNumber: string;
    status: string;
    student: {
      id: string;
      fullName: string;
      cpf: string | null;
      phone: string | null;
    };
  }[];
}

interface NonFinancialEnrollmentFormProps {
  classes: NonFinancialClassItem[];
}

export function NonFinancialEnrollmentForm({ classes }: NonFinancialEnrollmentFormProps) {
  const router = useRouter();
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id ?? "");

  // Student form fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [cpf, setCpf] = useState("");
  const [birthDate, setBirthDate] = useState("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Quick class creation state
  const [showNewClassForm, setShowNewClassForm] = useState(classes.length === 0);
  const [newCourseName, setNewCourseName] = useState("");
  const [newClassName, setNewClassName] = useState("");
  const [newClassShift, setNewClassShift] = useState<
    "MORNING" | "AFTERNOON" | "NIGHT" | "FULL_TIME"
  >("MORNING");
  const [newClassCapacity, setNewClassCapacity] = useState("40");
  const [isCreatingClass, setIsCreatingClass] = useState(false);
  const [classError, setClassError] = useState<string | null>(null);

  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? null;
  const activeEnrollments = selectedClass
    ? selectedClass.enrollments.filter((e) => e.status === "ACTIVE")
    : [];

  async function handleRegisterStudent(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!selectedClassId) {
      setError("Selecione uma turma antes de cadastrar o aluno.");
      return;
    }

    if (fullName.trim().length < 3) {
      setError("Informe o nome completo do aluno (mínimo 3 caracteres).");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await createNonFinancialEnrollmentAction({
        fullName: fullName.trim(),
        classId: selectedClassId,
        phone: phone.trim() || undefined,
        cpf: cpf.trim() || undefined,
        birthDate: birthDate.trim() || undefined,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      setSuccessMsg(
        `Aluno "${res.studentName}" adicionado à turma com registro ${res.enrollmentNumber} (sem cobrança financeira).`
      );
      setFullName("");
      setPhone("");
      setCpf("");
      setBirthDate("");
      router.refresh();
    } catch {
      setError("Erro inesperado ao cadastrar aluno. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleCreateQuickClass(e: React.FormEvent) {
    e.preventDefault();
    setClassError(null);

    if (newCourseName.trim().length < 2) {
      setClassError("Informe o nome do curso/atividade.");
      return;
    }
    if (newClassName.trim().length < 2) {
      setClassError("Informe o nome da turma.");
      return;
    }

    const today = new Date();
    const startDate = today.toISOString().slice(0, 10);
    const endDateObj = new Date(today);
    endDateObj.setMonth(endDateObj.getMonth() + 6);
    const endDate = endDateObj.toISOString().slice(0, 10);

    setIsCreatingClass(true);
    try {
      const res = await createClassAction({
        courseMode: "NEW",
        newCourseName: newCourseName.trim(),
        newCoursePrice: 0,
        newCourseDurationMonths: 1,
        name: newClassName.trim(),
        shift: newClassShift,
        room: "A definir",
        capacity: Number(newClassCapacity) || 40,
        startDate,
        endDate,
      });

      if (!res.success) {
        setClassError(res.error);
        return;
      }

      if (res.classId) {
        setSelectedClassId(res.classId);
      }
      setNewCourseName("");
      setNewClassName("");
      setShowNewClassForm(false);
      router.refresh();
    } catch {
      setClassError("Erro inesperado ao criar turma.");
    } finally {
      setIsCreatingClass(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Info Banner */}
      <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="text-sm font-semibold text-emerald-950">
              Cadastro Sem Gestão Financeira (Apenas Frequência)
            </p>
            <p className="text-xs text-emerald-800">
              Os alunos cadastrados nesta aba são vinculados diretamente à turma escolhida,{" "}
              <strong>sem gerar boletos, PIX, cobranças no Asaas ou acesso financeiro</strong>.
              Ideal para cursos livres ou turmas apenas para lista de assinatura.
            </p>
          </div>
        </div>
        <Link
          href="/academic/attendance/print"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-slate-800"
        >
          <Printer className="h-4 w-4" />
          Imprimir Lista de Frequência
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left Column: Class Selection + Student Registration Form */}
        <div className="space-y-6 lg:col-span-7">
          {/* Class Selector Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-blue-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  1. Selecione a Turma de Destino
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowNewClassForm((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <Plus className="h-3.5 w-3.5" />
                {showNewClassForm ? "Cancelar Nova Turma" : "Nova Turma (R$ 0,00)"}
              </button>
            </div>

            {showNewClassForm && (
              <form
                onSubmit={handleCreateQuickClass}
                className="mb-5 space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-900">
                  Criar Curso & Turma Sem Financeiro (Valor R$ 0,00)
                </p>

                {classError && (
                  <div className="flex items-center gap-2 rounded-md bg-red-50 p-2.5 text-xs text-red-700">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{classError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Nome do Curso / Evento *
                    </label>
                    <input
                      type="text"
                      value={newCourseName}
                      onChange={(e) => setNewCourseName(e.target.value)}
                      placeholder="Ex: Oficina de Redação"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Nome da Turma *
                    </label>
                    <input
                      type="text"
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      placeholder="Ex: Turma Única - Sábado"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Turno
                    </label>
                    <select
                      value={newClassShift}
                      onChange={(e) =>
                        setNewClassShift(
                          e.target.value as "MORNING" | "AFTERNOON" | "NIGHT" | "FULL_TIME"
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                    >
                      <option value="MORNING">Manhã</option>
                      <option value="AFTERNOON">Tarde</option>
                      <option value="NIGHT">Noite</option>
                      <option value="FULL_TIME">Integral</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Capacidade (vagas)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={500}
                      value={newClassCapacity}
                      onChange={(e) => setNewClassCapacity(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={isCreatingClass}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isCreatingClass ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Criando...
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        Criar Turma e Selecionar
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            <div>
              <label
                htmlFor="non-fin-class-select"
                className="mb-1.5 block text-xs font-medium text-slate-700"
              >
                Turma Ativa
              </label>
              <select
                id="non-fin-class-select"
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setError(null);
                  setSuccessMsg(null);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                {classes.length === 0 ? (
                  <option value="">Nenhuma turma ativa disponível — crie uma acima</option>
                ) : (
                  classes.map((cls) => {
                    const count = cls.enrollments.filter((e) => e.status === "ACTIVE").length;
                    return (
                      <option key={cls.id} value={cls.id}>
                        {cls.course.name} — {cls.name} ({cls.shift}) [{count}/{cls.capacity} alunos]
                      </option>
                    );
                  })
                )}
              </select>
            </div>
          </div>

          {/* Student Registration Form Card */}
          <form
            onSubmit={handleRegisterStudent}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="mb-4 flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-semibold text-slate-900">
                2. Dados do Aluno (Sem Cobrança)
              </h2>
            </div>

            {error && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Nome Completo do Aluno *
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Maria Clara Oliveira"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Telefone / WhatsApp (opcional)
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(84) 99999-9999"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  CPF (opcional)
                </label>
                <input
                  type="text"
                  value={cpf}
                  onChange={(e) => setCpf(e.target.value)}
                  placeholder="000.000.000-00"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700">
                  Data de Nascimento (opcional)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="submit"
                disabled={isSubmitting || !selectedClassId}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />
                    Adicionar à Turma (Sem Financeiro)
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Current Students in Selected Class */}
        <div className="lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Alunos na Turma
                </h2>
              </div>
              {selectedClass && (
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  {activeEnrollments.length} / {selectedClass.capacity}
                </span>
              )}
            </div>

            {!selectedClass ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                Selecione ou crie uma turma para visualizar os alunos.
              </div>
            ) : activeEnrollments.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">
                <ClipboardList className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                Nenhum aluno cadastrado nesta turma ainda.
              </div>
            ) : (
              <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
                {activeEnrollments
                  .slice()
                  .sort((a, b) =>
                    a.student.fullName.localeCompare(b.student.fullName, "pt-BR")
                  )
                  .map((enr, index) => (
                    <div
                      key={enr.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900">
                          {index + 1}. {enr.student.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          Reg: {enr.enrollmentNumber}
                          {enr.student.phone ? ` • ${enr.student.phone}` : ""}
                        </p>
                      </div>
                      <span className="ml-2 shrink-0 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                        Ativo
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {selectedClass && activeEnrollments.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <Link
                  href="/academic/attendance/print"
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" />
                  Ir para Impressão da Lista de Assinatura
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
