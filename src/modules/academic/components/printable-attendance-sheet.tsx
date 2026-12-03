"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatDate, formatPhone } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Printer,
  ArrowLeft,
  Users,
  FileText,
  SlidersHorizontal,
  AlertCircle,
} from "lucide-react";

export interface PrintableEnrolledStudent {
  enrollmentId: string;
  enrollmentNumber: string;
  enrollmentStatus: string;
  studentId: string;
  fullName: string;
  cpf?: string | null;
  phone?: string | null;
  classId: string;
  className: string;
}

export interface PrintableClassOption {
  id: string;
  name: string;
  shift: string;
  room: string;
  courseName: string;
  students: PrintableEnrolledStudent[];
}

interface PrintableAttendanceSheetProps {
  classes: PrintableClassOption[];
  initialClassId?: string;
  issuedByName: string;
}

const SHIFT_LABELS: Record<string, string> = {
  MORNING: "Manhã",
  AFTERNOON: "Tarde",
  NIGHT: "Noite",
  FULL_TIME: "Integral",
};

export function PrintableAttendanceSheet({
  classes,
  initialClassId,
  issuedByName,
}: PrintableAttendanceSheetProps) {
  const validInitialClass =
    initialClassId &&
    (initialClassId === "ALL" || classes.some((c) => c.id === initialClassId))
      ? initialClassId
      : classes[0]?.id || "ALL";

  const [selectedClassId, setSelectedClassId] = useState<string>(validInitialClass);
  const [statusFilter, setStatusFilter] = useState<"ACTIVE_AND_PENDING" | "ACTIVE_ONLY">(
    "ACTIVE_AND_PENDING"
  );
  const [documentTitle, setDocumentTitle] = useState("Lista de Presença");
  const [lessonDate, setLessonDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [leaveDateBlank, setLeaveDateBlank] = useState(false);
  const [subjectName, setSubjectName] = useState("");
  const [teacherName, setTeacherName] = useState("");
  const [customRoom, setCustomRoom] = useState("");
  const [extraBlankLines, setExtraBlankLines] = useState<number>(3);
  const [showEnrollmentNumber, setShowEnrollmentNumber] = useState(false);
  const [showPhone, setShowPhone] = useState(false);

  const selectedClass = useMemo(
    () => (selectedClassId === "ALL" ? null : classes.find((c) => c.id === selectedClassId) || null),
    [classes, selectedClassId]
  );

  // Consolida os alunos matriculados conforme turma e status selecionados
  const filteredStudents = useMemo(() => {
    const rawList: PrintableEnrolledStudent[] =
      selectedClassId === "ALL"
        ? classes.flatMap((c) => c.students)
        : selectedClass?.students || [];

    const byStatus = rawList.filter((item) => {
      if (statusFilter === "ACTIVE_ONLY") {
        return item.enrollmentStatus === "ACTIVE";
      }
      return item.enrollmentStatus === "ACTIVE" || item.enrollmentStatus === "PENDING_PAYMENT";
    });

    // Quando "Todas as Turmas" estiver selecionado, evita duplicar o mesmo aluno na mesma lista se desejar,
    // ou ordena alfabeticamente mantendo a turma vinculada
    const sorted = [...byStatus].sort((a, b) =>
      a.fullName.localeCompare(b.fullName, "pt-BR", { sensitivity: "base" })
    );

    if (selectedClassId === "ALL") {
      // Agrupa turmas para o mesmo aluno em "Todas as Turmas" para não aparecer 2 linhas para assinar
      const mergedMap = new Map<string, PrintableEnrolledStudent>();
      for (const item of sorted) {
        const existing = mergedMap.get(item.studentId);
        if (!existing) {
          mergedMap.set(item.studentId, { ...item });
        } else if (!existing.className.includes(item.className)) {
          existing.className = `${existing.className} • ${item.className}`;
        }
      }
      return Array.from(mergedMap.values());
    }

    return sorted;
  }, [classes, selectedClass, selectedClassId, statusFilter]);

  const formattedDateDisplay = leaveDateBlank
    ? "____ / ____ / ________"
    : lessonDate
    ? formatDate(lessonDate)
    : "____ / ____ / ________";

  const issuedAtFormatted = useMemo(() => {
    const now = new Date();
    return `${now.toLocaleDateString("pt-BR")} às ${now.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;
  }, []);

  function handlePrint() {
    window.print();
  }

  const totalRows = filteredStudents.length + extraBlankLines;

  return (
    <div className="space-y-6 pb-10 print:space-y-0 print:pb-0">
      {/* ============================================================== */}
      {/* BARRA DE CONTROLE E PERSONALIZAÇÃO (OCULTA NA IMPRESSÃO)        */}
      {/* ============================================================== */}
      <div className="space-y-4 print:hidden">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/academic/students">
              <Button variant="outline" size="sm" className="gap-1.5 text-xs text-slate-700 cursor-pointer">
                <ArrowLeft className="h-3.5 w-3.5" />
                Voltar para Alunos
              </Button>
            </Link>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-4 w-4 text-indigo-600" />
                Lista de Presença para Assinatura (PDF / Impressão)
              </h1>
              <p className="text-xs text-slate-500">
                Selecione a turma ou gere a relação geral com espaço para assinatura dos alunos matriculados.
              </p>
            </div>
          </div>

          <Button
            type="button"
            onClick={handlePrint}
            className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm cursor-pointer w-full sm:w-auto"
          >
            <Printer className="h-4 w-4" />
            Imprimir / Salvar em PDF
          </Button>
        </div>

        {/* Painel de Filtros e Campos do Cabeçalho */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
              Personalizar Folha de Presença
            </span>
            <span className="text-xs text-slate-500 flex items-center gap-1">
              <Users className="h-3.5 w-3.5 text-indigo-600" />
              <strong className="text-slate-900">{filteredStudents.length}</strong> aluno(s) matriculado(s)
              {extraBlankLines > 0 && ` + ${extraBlankLines} linha(s) extra(s)`}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <Label htmlFor="printClassSelect" className="text-xs font-semibold text-slate-700">
                Turma / Curso
              </Label>
              <select
                id="printClassSelect"
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setCustomRoom("");
                }}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 mt-1 font-medium"
              >
                <option value="ALL">Todas as Turmas (Lista Geral)</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name} ({cls.courseName})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <Label htmlFor="statusFilterSelect" className="text-xs font-semibold text-slate-700">
                Filtro de Matrícula
              </Label>
              <select
                id="statusFilterSelect"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "ACTIVE_AND_PENDING" | "ACTIVE_ONLY")
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 mt-1"
              >
                <option value="ACTIVE_AND_PENDING">Ativos + Aguardando Pagamento</option>
                <option value="ACTIVE_ONLY">Somente Matrículas Ativas</option>
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <Label htmlFor="lessonDateInput" className="text-xs font-semibold text-slate-700">
                  Data da Lista
                </Label>
                <label className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={leaveDateBlank}
                    onChange={(e) => setLeaveDateBlank(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  Em branco
                </label>
              </div>
              <Input
                id="lessonDateInput"
                type="date"
                disabled={leaveDateBlank}
                value={lessonDate}
                onChange={(e) => setLessonDate(e.target.value)}
                className="h-9 text-xs mt-1"
              />
            </div>

            <div>
              <Label htmlFor="extraLinesSelect" className="text-xs font-semibold text-slate-700">
                Linhas Extras em Branco
              </Label>
              <select
                id="extraLinesSelect"
                value={extraBlankLines}
                onChange={(e) => setExtraBlankLines(Number(e.target.value))}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 mt-1"
              >
                <option value={0}>Nenhuma linha extra</option>
                <option value={3}>+ 3 linhas em branco</option>
                <option value={5}>+ 5 linhas em branco</option>
                <option value={10}>+ 10 linhas em branco</option>
              </select>
            </div>

            <div>
              <Label htmlFor="docTitleInput" className="text-xs font-semibold text-slate-700">
                Título do Documento
              </Label>
              <Input
                id="docTitleInput"
                value={documentTitle}
                onChange={(e) => setDocumentTitle(e.target.value)}
                placeholder="Lista de Presença"
                className="h-9 text-xs mt-1"
              />
            </div>

            <div>
              <Label htmlFor="subjectInput" className="text-xs font-semibold text-slate-700">
                Disciplina / Assunto (opcional)
              </Label>
              <Input
                id="subjectInput"
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                placeholder="Ex: Redação, Física, Simulado..."
                className="h-9 text-xs mt-1"
              />
            </div>

            <div>
              <Label htmlFor="teacherInput" className="text-xs font-semibold text-slate-700">
                Professor(a) (opcional)
              </Label>
              <Input
                id="teacherInput"
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Deixe vazio p/ preencher à mão"
                className="h-9 text-xs mt-1"
              />
            </div>

            <div>
              <Label htmlFor="roomInput" className="text-xs font-semibold text-slate-700">
                Sala / Local (opcional)
              </Label>
              <Input
                id="roomInput"
                value={customRoom}
                onChange={(e) => setCustomRoom(e.target.value)}
                placeholder={selectedClass?.room || "Ex: Sala 02 / Auditório"}
                className="h-9 text-xs mt-1"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEnrollmentNumber}
                  onChange={(e) => setShowEnrollmentNumber(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Exibir Nº da Matrícula na tabela
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPhone}
                  onChange={(e) => setShowPhone(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                Exibir Telefone / WhatsApp
              </label>
            </div>

            <p className="text-[11px] text-slate-500">
              Dica: Ao clicar em <strong>Imprimir / Salvar em PDF</strong>, escolha{" "}
              <em>&ldquo;Salvar como PDF&rdquo;</em> no destino para baixar o arquivo.
            </p>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* FOLHA A4 IMPRIMÍVEL (DOCUMENTO OFICIAL COM LOGO E ASSINATURAS) */}
      {/* ============================================================== */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-md mx-auto max-w-[210mm] p-6 sm:p-10 text-slate-900 print:border-none print:shadow-none print:rounded-none print:max-w-none print:p-0 print:m-0">
        {/* Cabeçalho Institucional com Logo */}
        <div className="flex items-center justify-between gap-4 pb-4 border-b-2 border-slate-900">
          <div className="flex items-center gap-3.5">
            <img
              src="/call-logo.png"
              alt="Call Cursos Isolados"
              className="h-14 w-auto object-contain shrink-0"
            />
            <div>
              <h2 className="text-lg font-extrabold uppercase tracking-tight text-slate-900 leading-tight">
                Call Cursos Isolados
              </h2>
              <p className="text-[11px] text-slate-600 font-medium">
                Educação • Ideias • Pessoas para um mundo melhor
              </p>
              <p className="text-[10px] text-slate-500">
                Controle Acadêmico & Secretaria Escolar
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="inline-block bg-slate-900 text-white text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded">
              {documentTitle.trim() || "Lista de Presença"}
            </span>
            <p className="text-xs font-semibold text-slate-800 mt-1.5">
              Data: <span className="font-mono">{formattedDateDisplay}</span>
            </p>
            <p className="text-[11px] text-slate-500">
              Matriculados: <strong className="text-slate-800">{filteredStudents.length}</strong> aluno(s)
            </p>
          </div>
        </div>

        {/* Quadro de Identificação da Turma e Aula */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 my-4 p-3.5 rounded-lg border border-slate-300 bg-slate-50/70 print:bg-white text-xs">
          <div className="col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Turma / Curso
            </span>
            <p className="font-bold text-slate-900">
              {selectedClass
                ? `${selectedClass.name} — ${selectedClass.courseName}`
                : "Todas as Turmas (Relação Geral de Alunos Matriculados)"}
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 col-span-2 sm:col-span-1">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Turno
              </span>
              <p className="font-semibold text-slate-900">
                {selectedClass
                  ? SHIFT_LABELS[selectedClass.shift] || selectedClass.shift
                  : "Todos os turnos"}
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                Sala / Local
              </span>
              <p className="font-semibold text-slate-900">
                {customRoom.trim() || selectedClass?.room || "____________________"}
              </p>
            </div>
          </div>

          <div className="pt-1 border-t border-slate-200/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Disciplina / Assunto
            </span>
            <p className="font-semibold text-slate-900 mt-0.5">
              {subjectName.trim() || "________________________________________"}
            </p>
          </div>

          <div className="pt-1 border-t border-slate-200/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              Professor(a) / Aplicador
            </span>
            <p className="font-semibold text-slate-900 mt-0.5">
              {teacherName.trim() || "________________________________________"}
            </p>
          </div>
        </div>

        {/* Tabela de Alunos Matriculados com Espaço Amplo para Assinatura */}
        {totalRows === 0 ? (
          <div className="my-8 p-8 rounded-xl border border-dashed border-slate-300 text-center text-slate-500 text-sm flex flex-col items-center gap-2">
            <AlertCircle className="h-6 w-6 text-slate-400" />
            <p className="font-semibold text-slate-700">
              Nenhum aluno matriculado encontrado para esta seleção.
            </p>
            <p className="text-xs max-w-md">
              Verifique se há alunos cadastrados nesta turma ou ajuste o filtro de matrícula acima.
            </p>
          </div>
        ) : (
          <div className="mt-3">
            <table className="w-full border-collapse border border-slate-400 text-xs">
              <thead className="bg-slate-100 print:bg-slate-100 print:table-header-group">
                <tr>
                  <th className="border border-slate-400 px-2 py-2 text-center font-bold uppercase tracking-wider text-[10px] text-slate-700 w-10">
                    Nº
                  </th>
                  <th className="border border-slate-400 px-3 py-2 text-left font-bold uppercase tracking-wider text-[10px] text-slate-700">
                    Nome Completo do Aluno
                  </th>
                  {showEnrollmentNumber && (
                    <th className="border border-slate-400 px-2.5 py-2 text-center font-bold uppercase tracking-wider text-[10px] text-slate-700 w-28">
                      Matrícula
                    </th>
                  )}
                  {showPhone && (
                    <th className="border border-slate-400 px-2.5 py-2 text-center font-bold uppercase tracking-wider text-[10px] text-slate-700 w-28">
                      Telefone
                    </th>
                  )}
                  <th
                    className={`border border-slate-400 px-3 py-2 text-center font-bold uppercase tracking-wider text-[10px] text-slate-700 ${
                      showEnrollmentNumber || showPhone ? "w-[40%]" : "w-[50%]"
                    }`}
                  >
                    Assinatura do Aluno
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredStudents.map((st, idx) => (
                  <tr
                    key={`${st.enrollmentId}-${st.studentId}`}
                    className="even:bg-slate-50/40 print:break-inside-avoid"
                  >
                    <td className="border border-slate-400 px-2 py-2.5 text-center font-mono font-semibold text-slate-700">
                      {String(idx + 1).padStart(2, "0")}
                    </td>
                    <td className="border border-slate-400 px-3 py-2.5">
                      <p className="font-semibold text-slate-900 leading-snug">{st.fullName}</p>
                      {selectedClassId === "ALL" && (
                        <p className="text-[10px] text-slate-500 mt-0.5 leading-tight">
                          {st.className}
                        </p>
                      )}
                    </td>
                    {showEnrollmentNumber && (
                      <td className="border border-slate-400 px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-700">
                        {st.enrollmentNumber}
                      </td>
                    )}
                    {showPhone && (
                      <td className="border border-slate-400 px-2.5 py-2.5 text-center font-mono text-[11px] text-slate-700">
                        {st.phone ? formatPhone(st.phone) : "—"}
                      </td>
                    )}
                    <td className="border border-slate-400 px-3 py-2.5 h-10 align-bottom">
                      {/* Espaço em branco amplo para assinatura à caneta */}
                      <div className="w-full h-5" />
                    </td>
                  </tr>
                ))}

                {/* Linhas Extras em Branco */}
                {Array.from({ length: extraBlankLines }).map((_, extraIdx) => {
                  const rowNum = filteredStudents.length + extraIdx + 1;
                  return (
                    <tr
                      key={`extra-row-${extraIdx}`}
                      className="even:bg-slate-50/40 print:break-inside-avoid"
                    >
                      <td className="border border-slate-400 px-2 py-2.5 text-center font-mono text-slate-500">
                        {String(rowNum).padStart(2, "0")}
                      </td>
                      <td className="border border-slate-400 px-3 py-2.5 h-10" />
                      {showEnrollmentNumber && (
                        <td className="border border-slate-400 px-2.5 py-2.5 h-10" />
                      )}
                      {showPhone && (
                        <td className="border border-slate-400 px-2.5 py-2.5 h-10" />
                      )}
                      <td className="border border-slate-400 px-3 py-2.5 h-10" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Rodapé de Conferência e Assinatura do Professor / Secretaria */}
        <div className="mt-8 pt-4 print:break-inside-avoid">
          <div className="grid grid-cols-2 gap-10 pt-6">
            <div className="text-center">
              <div className="border-t border-slate-700 pt-1.5 text-[11px] font-semibold text-slate-800">
                Assinatura do(a) Professor(a) / Aplicador
              </div>
            </div>
            <div className="text-center">
              <div className="border-t border-slate-700 pt-1.5 text-[11px] font-semibold text-slate-800">
                Conferência Secretaria Acadêmica
              </div>
            </div>
          </div>

          <div className="mt-6 pt-2 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 text-[10px] text-slate-400">
            <span>Call Cursos Isolados • Documento Oficial para Registro de Frequência</span>
            <span>
              Emitido em {issuedAtFormatted} por {issuedByName}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
