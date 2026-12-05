"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatCurrency } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Users,
  Plus,
  School,
  Clock,
  ArrowRight,
  Trash2,
  AlertTriangle,
  Loader2,
  X,
  ShieldAlert,
  Printer,
  Pencil,
} from "lucide-react";
import { CreateClassModal, CourseOption } from "./create-class-modal";
import { EditClassModal, EditableClassItem } from "./edit-class-modal";
import { deleteClassAction } from "../actions/class.actions";

export interface ClassViewItem {
  id: string;
  courseId?: string;
  name: string;
  shift: string;
  room: string;
  capacity: number;
  startDate?: string;
  endDate?: string;
  isActive: boolean;
  course?: {
    id?: string;
    name: string;
    durationMonths: number;
    basePrice: string | number;
  } | null;
  enrollments?: any[];
}

interface ClassesPageClientProps {
  initialClasses: ClassViewItem[];
  availableCourses: CourseOption[];
  userRole?: string;
}

export function ClassesPageClient({
  initialClasses,
  availableCourses,
  userRole,
}: ClassesPageClientProps) {
  const router = useRouter();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [classToEdit, setClassToEdit] = useState<EditableClassItem | null>(null);
  const [classToDelete, setClassToDelete] = useState<ClassViewItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Toda a equipe da escola (Admin, Secretaria e Professores) tem autorização para criar e apagar turmas
  const canManageClasses = userRole !== "GUARDIAN";

  async function handleDeleteConfirm() {
    if (!classToDelete) return;

    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await deleteClassAction(classToDelete.id);
      if (res.success) {
        setClassToDelete(null);
        router.refresh();
      } else {
        setDeleteError(res.error || "Erro ao excluir turma.");
      }
    } catch (err: any) {
      setDeleteError(err?.message || "Erro inesperado ao excluir turma.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-indigo-600" />
            Cursos, Turmas e Lotação
          </h2>
          <p className="text-sm text-slate-500">
            Acompanhamento de salas, turnos e capacidade máxima de alunos por turma.
          </p>
        </div>

        {/* Botão de Criação de Turma — Liberado para equipe da escola */}
        {canManageClasses && (
          <div className="flex gap-3">
            <Button
              onClick={() => setIsModalOpen(true)}
              className="gap-2 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm font-semibold"
            >
              <Plus className="h-4 w-4" />
              Criar Nova Turma
            </Button>
          </div>
        )}
      </div>

      {initialClasses.length === 0 ? (
        <Card className="border-dashed border-slate-300 bg-slate-50/70">
          <CardContent className="py-12 text-center space-y-3">
            <BookOpen className="h-8 w-8 text-slate-400 mx-auto" />
            <div>
              <p className="text-sm font-bold text-slate-800">Nenhuma turma cadastrada no momento</p>
              <p className="text-xs text-slate-500 mt-1">
                Clique em &ldquo;Criar Nova Turma&rdquo; para cadastrar uma turma nova no banco de dados.
              </p>
            </div>
            {canManageClasses && (
              <Button
                onClick={() => setIsModalOpen(true)}
                className="gap-2 cursor-pointer bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm font-semibold"
              >
                <Plus className="h-4 w-4" />
                Criar Primeira Turma
              </Button>
            )}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2">
        {initialClasses.map((item) => {
          const occupied = item.enrollments?.length || 0;
          const capacity = item.capacity;
          const percentage = capacity > 0 ? Math.round((occupied / capacity) * 100) : 0;
          const isNearFull = percentage >= 85;

          return (
            <Card
              key={item.id}
              className="border-slate-200 shadow-sm flex flex-col justify-between hover:border-slate-300 transition-all"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Badge variant="outline" className="mb-2 bg-indigo-50/50 text-indigo-700 border-indigo-200">
                      {item.course?.name || "Curso Preparatório"}
                    </Badge>
                    <CardTitle className="text-lg font-bold text-slate-900 truncate">
                      {item.name}
                    </CardTitle>
                    <CardDescription className="flex items-center gap-2 mt-1">
                      <School className="h-3.5 w-3.5 text-slate-400" />
                      {item.room}
                      <span className="text-slate-300">•</span>
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      Turno:{" "}
                      {item.shift === "MORNING"
                        ? "Manhã"
                        : item.shift === "NIGHT"
                        ? "Noite"
                        : item.shift === "AFTERNOON"
                        ? "Tarde"
                        : "Integral"}
                    </CardDescription>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Badge variant={item.isActive ? "success" : "secondary"}>
                      {item.isActive ? "Ativa" : "Inativa"}
                    </Badge>

                    {/* Botão de Editar Curso e Turma */}
                    {canManageClasses && (
                      <button
                        type="button"
                        onClick={() => setClassToEdit(item)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                        title="Editar curso e turma"
                        aria-label={`Editar curso e turma ${item.name}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}

                    {/* Botão de Apagar Turma */}
                    {canManageClasses && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setClassToDelete(item);
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Apagar turma do banco de dados"
                        aria-label={`Apagar turma ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Indicador de Lotação */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-500 font-medium flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> Ocupação de Vagas:
                    </span>
                    <span className="font-bold text-slate-900">
                      {occupied} / {capacity} ({percentage}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full transition-all rounded-full ${
                        isNearFull ? "bg-amber-500" : "bg-indigo-600"
                      }`}
                      style={{ width: `${Math.min(percentage, 100)}%` }}
                    />
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-between text-xs">
                  <div>
                    <span className="text-slate-400">Mensalidade Padrão:</span>
                    <p className="font-semibold text-slate-800">
                      {formatCurrency(item.course?.basePrice || 0)}/mês
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Duração:</span>
                    <p className="font-semibold text-slate-800">
                      {item.course?.durationMonths || 0} meses
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-400">Vagas Livres:</span>
                    <p
                      className={`font-bold ${
                        capacity - occupied <= 5
                          ? "text-rose-600"
                          : "text-emerald-600"
                      }`}
                    >
                      {Math.max(0, capacity - occupied)} restantes
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Link href={`/academic/enrollments/new?classId=${item.id}`} className="flex-1 min-w-[140px]">
                    <Button variant="default" size="sm" className="w-full text-xs">
                      Matricular nesta Turma
                    </Button>
                  </Link>
                  <Link href={`/academic/students?classId=${item.id}`}>
                    <Button variant="outline" size="sm" className="text-xs gap-1">
                      Ver Alunos
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </Link>
                  {(userRole === "ADMIN" || userRole === "SECRETARY") && (
                    <Link href={`/academic/attendance/print?classId=${item.id}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-xs gap-1 border-indigo-200 text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                        title="Gerar Lista de Presença em PDF para assinatura dos alunos"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Lista de Presença
                      </Button>
                    </Link>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Modal de Criação de Turma */}
      <CreateClassModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        availableCourses={availableCourses}
      />

      {/* Modal de Edição de Curso e Turma */}
      <EditClassModal
        classItem={classToEdit}
        onClose={() => setClassToEdit(null)}
      />

      {/* Modal de Confirmação de Exclusão Permanente de Turma */}
      {classToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150">
          <Card className="w-full max-w-md shadow-2xl border-slate-200">
            <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
                <CardTitle className="text-base font-bold text-slate-900">
                  Você tem certeza que deseja apagar esta turma?
                </CardTitle>
              </div>
              <button
                type="button"
                onClick={() => setClassToDelete(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>

            <CardContent className="pt-4 space-y-4">
              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{deleteError}</span>
                </div>
              )}

              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-xs">
                <p className="text-slate-500 font-medium">Turma selecionada para exclusão:</p>
                <p className="font-bold text-slate-900 text-sm">{classToDelete.name}</p>
                <p className="text-slate-600">
                  {classToDelete.course?.name || "Curso Preparatório"} • Sala: {classToDelete.room}
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-slate-500">Alunos ativos vinculados:</span>
                  <span className={`font-bold ${(classToDelete.enrollments?.length || 0) > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                    {classToDelete.enrollments?.length || 0} aluno(s)
                  </span>
                </div>
              </div>

              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 text-xs space-y-1.5">
                <p className="font-bold flex items-center gap-1.5 text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Você tem certeza que você deseja apagar uma turma?
                </p>
                <p className="text-[11px] leading-relaxed text-rose-800">
                  Esta ação é <strong>irreversível</strong> e vai excluir a turma, bem como todas as matrículas, cobranças/faturas, aulas e históricos ligados a ela de <strong>todo o banco de dados</strong>.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setClassToDelete(null)}
                  disabled={deleting}
                  className="cursor-pointer text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteConfirm}
                  disabled={deleting}
                  className="gap-2 cursor-pointer text-xs font-semibold"
                >
                  {deleting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Apagando do Banco...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3.5 w-3.5" />
                      Sim, Apagar Turma do Banco
                    </>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
