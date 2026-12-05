"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { updateClassAndCourseAction } from "../actions/class.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Pencil, Save, X, Loader2 } from "lucide-react";

export interface EditableClassItem {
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
}

interface EditClassModalProps {
  classItem: EditableClassItem | null;
  onClose: () => void;
}

export function EditClassModal({ classItem, onClose }: EditClassModalProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [courseName, setCourseName] = useState("");
  const [courseBasePrice, setCourseBasePrice] = useState("0");
  const [courseDurationMonths, setCourseDurationMonths] = useState(10);

  const [className, setClassName] = useState("");
  const [shift, setShift] = useState<"MORNING" | "AFTERNOON" | "NIGHT" | "FULL_TIME">("MORNING");
  const [room, setRoom] = useState("");
  const [capacity, setCapacity] = useState(45);
  const [startDate, setStartDate] = useState("2026-02-01");
  const [endDate, setEndDate] = useState("2026-11-30");
  const [isActive, setIsActive] = useState(true);

  useEffect(() => {
    if (!classItem) return;
    setError(null);
    setCourseName(classItem.course?.name || "");
    setCourseBasePrice(String(classItem.course?.basePrice ?? "0"));
    setCourseDurationMonths(Number(classItem.course?.durationMonths || 10));
    setClassName(classItem.name || "");
    setShift((classItem.shift as any) || "MORNING");
    setRoom(classItem.room || "");
    setCapacity(Number(classItem.capacity || 45));
    setStartDate(String(classItem.startDate || "2026-02-01").slice(0, 10));
    setEndDate(String(classItem.endDate || "2026-11-30").slice(0, 10));
    setIsActive(Boolean(classItem.isActive));
  }, [classItem]);

  if (!classItem) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!classItem) return;

    setLoading(true);
    setError(null);

    try {
      const res = await updateClassAndCourseAction({
        classId: classItem.id,
        courseId: classItem.course?.id || classItem.courseId || "",
        courseName,
        courseBasePrice: Number(courseBasePrice),
        courseDurationMonths: Number(courseDurationMonths),
        className,
        shift,
        room,
        capacity: Number(capacity),
        startDate,
        endDate,
        isActive,
      });

      if (res.success) {
        onClose();
        router.refresh();
      } else {
        setError(res.error || "Erro ao atualizar curso/turma.");
      }
    } catch (err: any) {
      setError(err?.message || "Erro inesperado ao salvar alterações.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto animate-in fade-in duration-150">
      <Card className="w-full max-w-lg shadow-2xl border-slate-200 my-auto">
        <CardHeader className="flex flex-row items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Pencil className="h-4 w-4 text-indigo-600" />
              Editar Curso & Turma
            </CardTitle>
            <CardDescription className="text-xs">
              Atualize nome do curso, mensalidade padrão, duração, sala, turno ou capacidade.
            </CardDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </CardHeader>

        <form onSubmit={handleSubmit}>
          <CardContent className="space-y-4 pt-4 text-xs">
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}

            {/* Seção 1: Dados do Curso */}
            <div className="p-3.5 rounded-xl bg-indigo-50/50 border border-indigo-100 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                1. Dados do Curso Vinculado
              </p>
              <div>
                <Label htmlFor="editCourseName" className="text-xs font-semibold text-slate-800">
                  Nome do Curso / Isolada *
                </Label>
                <Input
                  id="editCourseName"
                  required
                  value={courseName}
                  onChange={(e) => setCourseName(e.target.value)}
                  className="mt-1 h-9 text-xs bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="editCoursePrice" className="text-xs font-semibold text-slate-800">
                    Mensalidade Padrão (R$) *
                  </Label>
                  <Input
                    id="editCoursePrice"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={courseBasePrice}
                    onChange={(e) => setCourseBasePrice(e.target.value)}
                    className="mt-1 h-9 text-xs bg-white"
                  />
                </div>
                <div>
                  <Label htmlFor="editCourseDuration" className="text-xs font-semibold text-slate-800">
                    Duração (Meses) *
                  </Label>
                  <Input
                    id="editCourseDuration"
                    type="number"
                    min={1}
                    max={36}
                    required
                    value={courseDurationMonths}
                    onChange={(e) => setCourseDurationMonths(Number(e.target.value))}
                    className="mt-1 h-9 text-xs bg-white"
                  />
                </div>
              </div>
            </div>

            {/* Seção 2: Dados da Turma */}
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                2. Dados da Turma
              </p>

              <div>
                <Label htmlFor="editClassName" className="text-xs font-semibold">
                  Nome da Turma *
                </Label>
                <Input
                  id="editClassName"
                  required
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="mt-1 h-9 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="editShift" className="text-xs font-semibold">
                    Turno *
                  </Label>
                  <select
                    id="editShift"
                    value={shift}
                    onChange={(e) => setShift(e.target.value as any)}
                    className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs mt-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="MORNING">Manhã</option>
                    <option value="AFTERNOON">Tarde</option>
                    <option value="NIGHT">Noite</option>
                    <option value="FULL_TIME">Integral</option>
                  </select>
                </div>

                <div>
                  <Label htmlFor="editRoom" className="text-xs font-semibold">
                    Sala / Auditório *
                  </Label>
                  <Input
                    id="editRoom"
                    required
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="editCapacity" className="text-xs font-semibold">
                    Capacidade *
                  </Label>
                  <Input
                    id="editCapacity"
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={capacity}
                    onChange={(e) => setCapacity(Number(e.target.value))}
                    className="mt-1 h-9 text-xs"
                  />
                </div>

                <div>
                  <Label htmlFor="editStartDate" className="text-xs font-semibold">
                    Início *
                  </Label>
                  <Input
                    id="editStartDate"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>

                <div>
                  <Label htmlFor="editEndDate" className="text-xs font-semibold">
                    Término *
                  </Label>
                  <Input
                    id="editEndDate"
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="editClassActive"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
                />
                <Label htmlFor="editClassActive" className="text-xs font-medium text-slate-700 cursor-pointer">
                  Turma ativa (disponível para novas matrículas)
                </Label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onClose}
                disabled={loading}
                className="text-xs cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={loading}
                className="text-xs gap-1.5 bg-indigo-600 hover:bg-indigo-700 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    Salvar Alterações
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </form>
      </Card>
    </div>
  );
}
