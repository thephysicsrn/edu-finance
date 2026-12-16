"use client";

import { useState, useEffect, Fragment } from "react";
import { useRouter, usePathname } from "next/navigation";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Printer,
  FileSpreadsheet,
  Layers,
  BookOpen,
  DollarSign,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  Building,
  Calendar,
  Filter,
} from "lucide-react";

export interface ClassFinancialDetail {
  classId: string;
  className: string;
  shift: string;
  enrollmentCount: number;
  totalTuition: number;        // Mensalidades (Serviço educacional)
  totalMaterial: number;       // Taxa de Material (Apostilas / didático discriminado)
  totalEnrollmentFee: number;  // Taxa de matrícula (exibida apenas se > 0)
  totalExpected: number;       // Soma total prevista
  totalPaid: number;           // Total recebido
  totalPaidExternal?: number;  // Total quitado externamente (transição)
  totalPaidPlatform?: number;  // Total recebido via Asaas / Balcão
  totalOverdue: number;        // Total em atraso
  recoveryRate: number;
  studentsList?: Array<{
    studentName: string;
    guardianName: string;
    tuitionValue: number;
    materialValue: number;
    paidAmount?: number;
    pendingAmount?: number;
    paymentOrigin?: string;
    invoicesCount: number;
    paidCount: number;
    pendingCount: number;
    status: string;
  }>;
}

export interface ReceivableRecordItem {
  id: string;
  classId: string;
  className: string;
  studentName: string;
  guardianName: string;
  invoiceType: string;
  installmentNumber: number;
  totalInstallments: number;
  dueDate: string;
  paidAt: string | null;
  status: string;
  gateway: string;
  paymentMethod: string | null;
  cardInstallments: number | null;
  finalAmount: number;
  notes: string | null;
}

interface FinancialReportByClassProps {
  initialClasses: ClassFinancialDetail[];
  receivableRecords?: ReceivableRecordItem[];
  initialStartDate?: string;
  initialEndDate?: string;
}

export function FinancialReportByClass({
  initialClasses,
  receivableRecords = [],
  initialStartDate = "",
  initialEndDate = "",
}: FinancialReportByClassProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>("ALL");
  const [showStudentsBreakdown, setShowStudentsBreakdown] = useState<boolean>(true);
  const [showEmptyClasses, setShowEmptyClasses] = useState<boolean>(false);
  const [originFilter, setOriginFilter] = useState<"ALL" | "EXTERNAL_PAYMENT" | "ASAAS" | "SCHOOL_DESK">("ALL");
  const [startDateInput, setStartDateInput] = useState<string>(initialStartDate);
  const [endDateInput, setEndDateInput] = useState<string>(initialEndDate);

  useEffect(() => {
    setStartDateInput(initialStartDate);
    setEndDateInput(initialEndDate);
  }, [initialStartDate, initialEndDate]);

  function applyDateRange(nextStart: string, nextEnd: string) {
    const params = new URLSearchParams();
    if (nextStart) params.set("startDate", nextStart);
    if (nextEnd) params.set("endDate", nextEnd);
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  function applyQuickPreset(preset: "THIS_MONTH" | "LAST_MONTH" | "THIS_YEAR" | "ALL") {
    const now = new Date();
    const toIso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

    if (preset === "ALL") {
      setStartDateInput("");
      setEndDateInput("");
      applyDateRange("", "");
      return;
    }

    if (preset === "THIS_MONTH") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const s = toIso(start);
      const e = toIso(end);
      setStartDateInput(s);
      setEndDateInput(e);
      applyDateRange(s, e);
      return;
    }

    if (preset === "LAST_MONTH") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      const s = toIso(start);
      const e = toIso(end);
      setStartDateInput(s);
      setEndDateInput(e);
      applyDateRange(s, e);
      return;
    }

    const start = new Date(now.getFullYear(), 0, 1);
    const end = new Date(now.getFullYear(), 11, 31);
    const s = toIso(start);
    const e = toIso(end);
    setStartDateInput(s);
    setEndDateInput(e);
    applyDateRange(s, e);
  }

  const periodLabel =
    initialStartDate && initialEndDate
      ? `${formatDate(initialStartDate)} a ${formatDate(initialEndDate)}`
      : initialStartDate
      ? `A partir de ${formatDate(initialStartDate)}`
      : initialEndDate
      ? `Até ${formatDate(initialEndDate)}`
      : "Todo o período";

  const filteredClasses = initialClasses.filter((c) => {
    if (selectedClassFilter !== "ALL") {
      return c.classId === selectedClassFilter;
    }
    if (!showEmptyClasses) {
      return c.totalExpected > 0 || c.enrollmentCount > 0 || (c.studentsList?.length || 0) > 0;
    }
    return true;
  });

  // Totais Gerais Contábeis
  const grandExpected = filteredClasses.reduce((acc, c) => acc + c.totalExpected, 0);
  const grandTuition = filteredClasses.reduce((acc, c) => acc + c.totalTuition, 0);
  const grandMaterial = filteredClasses.reduce((acc, c) => acc + c.totalMaterial, 0);
  const grandFee = filteredClasses.reduce((acc, c) => acc + c.totalEnrollmentFee, 0);
  const grandPaid = filteredClasses.reduce((acc, c) => acc + c.totalPaid, 0);
  const grandPaidExternal = filteredClasses.reduce((acc, c) => acc + (c.totalPaidExternal || 0), 0);
  const grandPaidPlatform = filteredClasses.reduce((acc, c) => acc + (c.totalPaidPlatform || 0), 0);
  const grandOverdue = filteredClasses.reduce((acc, c) => acc + c.totalOverdue, 0);
  const grandRate = grandExpected > 0 ? Math.round((grandPaid / grandExpected) * 100) : 0;
  const hasEnrollmentFee = grandFee > 0;

  function formatPaymentMethodLabel(method?: string | null, installments?: number | null) {
    if (!method) return "-";
    switch (method) {
      case "CREDIT_CARD":
        return installments && installments > 1
          ? `Cartão Crédito (${installments}x)`
          : "Cartão Crédito (À Vista)";
      case "DEBIT_CARD":
        return "Cartão Débito";
      case "PIX":
        return "PIX";
      case "CASH":
        return "Dinheiro";
      case "BOLETO":
        return "Boleto";
      case "BANK_TRANSFER":
        return "Transferência";
      default:
        return method;
    }
  }

  function formatOriginLabel(gateway: string) {
    if (gateway === "EXTERNAL_PAYMENT") return "Pagamento Externo";
    if (gateway === "SCHOOL_DESK") return "Balcão Escola";
    if (gateway?.startsWith("ASAAS")) return "Asaas";
    return gateway || "Interno";
  }

  const filteredReceivables = receivableRecords.filter((rec) => {
    if (selectedClassFilter !== "ALL" && rec.classId !== selectedClassFilter) {
      return false;
    }
    if (originFilter === "EXTERNAL_PAYMENT") return rec.gateway === "EXTERNAL_PAYMENT";
    if (originFilter === "SCHOOL_DESK") return rec.gateway === "SCHOOL_DESK";
    if (originFilter === "ASAAS") return rec.gateway?.startsWith("ASAAS");
    return true;
  });

  function handlePrintReport() {
    window.print();
  }

  function handleExportCsv() {
    if (!filteredClasses || filteredClasses.length === 0) {
      alert("Não há dados para exportar no período e turma selecionados.");
      return;
    }

    const escapeCell = (val: string | number) =>
      `"${String(val ?? "").replace(/"/g, '""')}"`;
    const formatNum = (val: number) => val.toFixed(2).replace(".", ",");

    const shiftLabel = (shift: string) =>
      shift === "MORNING" ? "Manhã" : shift === "NIGHT" ? "Noite" : shift === "AFTERNOON" ? "Tarde" : shift;

    const lines: string[] = [];
    lines.push([escapeCell("RELATÓRIO FINANCEIRO EXECUTIVO & FECHAMENTO POR TURMA")].join(";"));
    lines.push([escapeCell("Período de Extração"), escapeCell(periodLabel)].join(";"));
    lines.push([escapeCell("Data de Emissão"), escapeCell(formatDate(new Date()))].join(";"));
    lines.push("");

    const headers = [
      "Turma",
      "Turno",
      "Alunos Ativos",
      "Mensalidades (R$)",
      "Material Didático (R$)",
      ...(hasEnrollmentFee ? ["Taxa Matrícula (R$)"] : []),
      "Total Previsto (R$)",
      "Total Pago (R$)",
      "Pago Plataforma/Balcão (R$)",
      "Pago Externo (R$)",
      "Total em Atraso (R$)",
      "Taxa Adimplência (%)",
    ];
    lines.push(headers.map(escapeCell).join(";"));

    for (const c of filteredClasses) {
      lines.push(
        [
          escapeCell(c.className),
          escapeCell(shiftLabel(c.shift)),
          c.enrollmentCount,
          formatNum(c.totalTuition),
          formatNum(c.totalMaterial),
          ...(hasEnrollmentFee ? [formatNum(c.totalEnrollmentFee)] : []),
          formatNum(c.totalExpected),
          formatNum(c.totalPaid),
          formatNum(c.totalPaidPlatform || 0),
          formatNum(c.totalPaidExternal || 0),
          formatNum(c.totalOverdue),
          escapeCell(`${c.recoveryRate}%`),
        ].join(";")
      );
    }

    lines.push(
      [
        escapeCell("TOTAL CONSOLIDADO"),
        escapeCell("-"),
        filteredClasses.reduce((acc, c) => acc + c.enrollmentCount, 0),
        formatNum(grandTuition),
        formatNum(grandMaterial),
        ...(hasEnrollmentFee ? [formatNum(grandFee)] : []),
        formatNum(grandExpected),
        formatNum(grandPaid),
        formatNum(grandPaidPlatform),
        formatNum(grandPaidExternal),
        formatNum(grandOverdue),
        escapeCell(`${grandRate}%`),
      ].join(";")
    );

    if (showStudentsBreakdown) {
      const studentRows: string[] = [];
      for (const cls of filteredClasses) {
        for (const st of cls.studentsList || []) {
          studentRows.push(
            [
              escapeCell(cls.className),
              escapeCell(st.studentName),
              escapeCell(st.guardianName),
              escapeCell(st.paymentOrigin || "Asaas"),
              formatNum(st.tuitionValue),
              formatNum(st.materialValue),
              formatNum(st.paidAmount || 0),
              formatNum(st.pendingAmount || 0),
              st.paidCount,
              st.invoicesCount,
              escapeCell(st.pendingCount === 0 ? "Em dia" : `${st.pendingCount} pendente(s)`),
            ].join(";")
          );
        }
      }

      if (studentRows.length > 0) {
        lines.push("");
        lines.push([escapeCell("DETALHAMENTO POR ALUNO NO PERÍODO")].join(";"));
        lines.push(
          [
            "Turma",
            "Aluno",
            "Responsável Legal",
            "Origem Cobrança",
            "Mensalidade Curso (R$)",
            "Cota Material (R$)",
            "Pago (R$)",
            "Em Aberto (R$)",
            "Parcelas Pagas",
            "Total Parcelas",
            "Status",
          ]
            .map(escapeCell)
            .join(";")
        );
        lines.push(...studentRows);
      }
    }

    if (filteredReceivables.length > 0) {
      lines.push("");
      lines.push([escapeCell("REGISTROS DE RECEBÍVEIS & PAGAMENTOS EXTERNOS NO PERÍODO")].join(";"));
      lines.push(
        [
          "Turma",
          "Aluno",
          "Responsável Legal",
          "Tipo",
          "Parcela",
          "Origem",
          "Forma Pagamento",
          "Data Pagamento",
          "Vencimento",
          "Valor (R$)",
          "Status",
          "Observações",
        ]
          .map(escapeCell)
          .join(";")
      );

      for (const rec of filteredReceivables) {
        const tipoLabel =
          rec.invoiceType === "MATERIAL"
            ? "Material Didático"
            : rec.invoiceType === "ENROLLMENT_FEE"
            ? "Taxa Matrícula"
            : "Mensalidade";
        const parcelaLabel =
          rec.invoiceType === "TUITION"
            ? `${rec.installmentNumber}/${rec.totalInstallments}`
            : "Única";
        const statusLabel =
          rec.status === "PAID" ? "Quitado" : rec.status === "OVERDUE" ? "Em Atraso" : "A Vencer";

        lines.push(
          [
            escapeCell(rec.className),
            escapeCell(rec.studentName),
            escapeCell(rec.guardianName),
            escapeCell(tipoLabel),
            escapeCell(parcelaLabel),
            escapeCell(formatOriginLabel(rec.gateway)),
            escapeCell(formatPaymentMethodLabel(rec.paymentMethod, rec.cardInstallments)),
            escapeCell(rec.paidAt ? formatDate(rec.paidAt) : "-"),
            escapeCell(formatDate(rec.dueDate)),
            formatNum(rec.finalAmount),
            escapeCell(statusLabel),
            escapeCell(rec.notes || ""),
          ].join(";")
        );
      }
    }

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);

    const periodSlug =
      initialStartDate || initialEndDate
        ? `${initialStartDate || "inicio"}_a_${initialEndDate || "hoje"}`
        : new Date().toISOString().split("T")[0];

    const link = document.createElement("a");
    link.href = url;
    link.download = `relatorio_executivo_${periodSlug}.csv`;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();

    window.setTimeout(() => {
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    }, 1000);
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho de Impressão Oficial (Aparece apenas na impressão) */}
      <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-black text-slate-900">CURSINHO PRÉ-VESTIBULAR & CONCURSOS</h1>
            <p className="text-xs text-slate-600">Relatório Administrativo de Fechamento Contábil por Turma</p>
          </div>
          <div className="text-right text-xs text-slate-500">
            <p>Período: <strong>{periodLabel}</strong></p>
            <p>Data de Emissão: {formatDate(new Date())}</p>
            <p>Critério: Separação de Serviço Educacional vs. Material Didático</p>
          </div>
        </div>
      </div>

      {/* Painel de Calendário (Data Inicial & Data Final) + Ações Administrativas */}
      <Card className="border-slate-200 shadow-xs print:hidden">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <Label htmlFor="reportStartDate" className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  Data Inicial
                </Label>
                <Input
                  id="reportStartDate"
                  type="date"
                  value={startDateInput}
                  onChange={(e) => setStartDateInput(e.target.value)}
                  className="h-9 text-xs w-40 bg-white"
                />
              </div>

              <div>
                <Label htmlFor="reportEndDate" className="text-xs font-bold text-slate-700 flex items-center gap-1.5 mb-1">
                  <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                  Data Final
                </Label>
                <Input
                  id="reportEndDate"
                  type="date"
                  value={endDateInput}
                  min={startDateInput || undefined}
                  onChange={(e) => setEndDateInput(e.target.value)}
                  className="h-9 text-xs w-40 bg-white"
                />
              </div>

              <Button
                type="button"
                size="sm"
                onClick={() => applyDateRange(startDateInput, endDateInput)}
                className="h-9 px-4 text-xs bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Aplicar Período
              </Button>

              {(initialStartDate || initialEndDate || startDateInput || endDateInput) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => applyQuickPreset("ALL")}
                  className="h-9 px-3 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  Limpar Datas
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">Atalhos:</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyQuickPreset("THIS_MONTH")}
                className="h-7 px-2.5 text-[11px] cursor-pointer"
              >
                Mês Atual
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyQuickPreset("LAST_MONTH")}
                className="h-7 px-2.5 text-[11px] cursor-pointer"
              >
                Mês Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyQuickPreset("THIS_YEAR")}
                className="h-7 px-2.5 text-[11px] cursor-pointer"
              >
                Este Ano
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyQuickPreset("ALL")}
                className="h-7 px-2.5 text-[11px] cursor-pointer"
              >
                Todo Período
              </Button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <Filter className="h-4 w-4 text-slate-500" />
              <span className="text-xs font-semibold text-slate-700">Filtrar Turma:</span>
              <select
                value={selectedClassFilter}
                onChange={(e) => setSelectedClassFilter(e.target.value)}
                className="text-xs rounded-lg border border-slate-300 p-2 bg-white text-slate-900 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-hidden"
              >
                <option value="ALL">Todas as Turmas (Consolidado)</option>
                {initialClasses.map((c) => (
                  <option key={c.classId} value={c.classId}>
                    {c.className} ({c.shift === "MORNING" ? "Manhã" : c.shift === "NIGHT" ? "Noite" : "Tarde"})
                  </option>
                ))}
              </select>
              <Badge variant="outline" className="text-[11px] bg-indigo-50 text-indigo-700 border-indigo-200">
                Período: {periodLabel}
              </Badge>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="text-xs gap-1.5 text-slate-700 hover:text-emerald-700 hover:bg-emerald-50 border-slate-300 cursor-pointer"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                Exportar Planilha (CSV)
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handlePrintReport}
                className="text-xs gap-1.5 text-indigo-700 hover:text-indigo-800 hover:bg-indigo-50 border-indigo-200 cursor-pointer"
              >
                <Printer className="h-4 w-4 text-indigo-600" />
                Extrair / Imprimir Relatório
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Cards de Resumo Contábil com Discriminação da Taxa de Material */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4 print:grid-cols-4">
        <Card className="border-slate-200">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Total Faturado Previsto
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="text-xl font-extrabold text-slate-900">
              {formatCurrency(grandExpected)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1 space-y-0.5">
              <p className="flex justify-between">
                <span>Mensalidades:</span>
                <span className="font-semibold">{formatCurrency(grandTuition)}</span>
              </p>
              <p className="flex justify-between text-amber-700 font-medium">
                <span>Material Didático:</span>
                <span className="font-bold">{formatCurrency(grandMaterial)}</span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              Receita Liquidada (Pago)
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="text-xl font-extrabold text-emerald-600">
              {formatCurrency(grandPaid)}
            </div>
            <p className="text-[11px] text-emerald-700/80 mt-1 flex items-center gap-1 font-medium">
              <ArrowUpRight className="h-3.5 w-3.5" /> {grandRate}% do previsto realizado
            </p>
            {(grandPaidExternal > 0 || grandPaidPlatform > 0) && (
              <div className="text-[10px] text-slate-500 mt-1 space-y-0.5 pt-1 border-t border-slate-100">
                <p className="flex justify-between">
                  <span>Asaas / Balcão:</span>
                  <span className="font-semibold text-slate-700">{formatCurrency(grandPaidPlatform)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Externo (Transição):</span>
                  <span className="font-semibold text-emerald-700">{formatCurrency(grandPaidExternal)}</span>
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-[11px] font-bold text-rose-700 uppercase tracking-wider">
              Inadimplência / Atraso
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="text-xl font-extrabold text-rose-600">
              {formatCurrency(grandOverdue)}
            </div>
            <p className="text-[11px] text-rose-700/80 mt-1 flex items-center gap-1 font-medium">
              <ArrowDownRight className="h-3.5 w-3.5" /> Saldo a recuperar em cobrança
            </p>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader className="pb-1 pt-4 px-4">
            <CardTitle className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
              Taxa de Material Total
            </CardTitle>
          </CardHeader>
          <CardContent className="px-4 pb-4">
            <div className="text-xl font-extrabold text-amber-800">
              {formatCurrency(grandMaterial)}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Separado para critérios fiscais & contábeis
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Tabela de Fechamento Financeiro Dividida por Turma */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Layers className="h-5 w-5 text-indigo-600" />
                Quadro Contábil Dividido por Turma
              </CardTitle>
              <CardDescription className="text-xs">
                Valores discriminados entre Mensalidades do Curso e Material Didático para fins contábeis e fiscais.
              </CardDescription>
            </div>
            <div className="print:hidden flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEmptyClasses}
                  onChange={(e) => setShowEmptyClasses(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer"
                />
                <span className="font-medium">Mostrar turmas sem movimentação</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showStudentsBreakdown}
                  onChange={(e) => setShowStudentsBreakdown(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 h-4 w-4 cursor-pointer"
                />
                <span className="font-medium">Exibir alunos de cada turma</span>
              </label>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead className="font-bold text-slate-900">Turma / Turno</TableHead>
                  <TableHead className="text-center font-bold text-slate-900">Alunos</TableHead>
                  <TableHead className="text-right font-bold text-slate-900">
                    Mensalidades
                    <span className="block text-[10px] font-normal text-slate-500">Serviço Educacional</span>
                  </TableHead>
                  <TableHead className="text-right font-bold text-amber-800">
                    Taxa Material
                    <span className="block text-[10px] font-normal text-amber-700">Apostilas / Livros</span>
                  </TableHead>
                  {hasEnrollmentFee && (
                    <TableHead className="text-right font-bold text-slate-900">Taxa Matrícula</TableHead>
                  )}
                  <TableHead className="text-right font-bold text-slate-900">Total Previsto</TableHead>
                  <TableHead className="text-right font-bold text-emerald-700">Total Pago</TableHead>
                  <TableHead className="text-right font-bold text-rose-700">Em Atraso</TableHead>
                  <TableHead className="text-center font-bold text-slate-900">Adimplência</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredClasses.map((cf) => {
                  const classStudents = cf.studentsList || [];
                  const colSpanCount = hasEnrollmentFee ? 9 : 8;
                  return (
                    <Fragment key={cf.classId}>
                      <TableRow className="hover:bg-slate-50/80">
                        <TableCell>
                          <p className="font-bold text-slate-900 text-sm">{cf.className}</p>
                          <p className="text-xs text-slate-500">
                            Turno: {cf.shift === "MORNING" ? "Manhã" : cf.shift === "NIGHT" ? "Noite" : "Tarde"}
                          </p>
                        </TableCell>

                        <TableCell className="text-center font-bold text-slate-800">
                          {cf.enrollmentCount}
                        </TableCell>

                        <TableCell className="text-right font-medium text-slate-700 text-xs">
                          {formatCurrency(cf.totalTuition)}
                        </TableCell>

                        <TableCell className="text-right font-bold text-amber-800 text-xs bg-amber-50/30">
                          {formatCurrency(cf.totalMaterial)}
                        </TableCell>

                        {hasEnrollmentFee && (
                          <TableCell className="text-right font-medium text-slate-600 text-xs">
                            {formatCurrency(cf.totalEnrollmentFee)}
                          </TableCell>
                        )}

                        <TableCell className="text-right font-extrabold text-slate-900 text-xs">
                          {formatCurrency(cf.totalExpected)}
                        </TableCell>

                        <TableCell className="text-right font-bold text-emerald-600 text-xs">
                          {formatCurrency(cf.totalPaid)}
                        </TableCell>

                        <TableCell className="text-right font-semibold text-rose-600 text-xs">
                          {formatCurrency(cf.totalOverdue)}
                        </TableCell>

                        <TableCell className="text-center">
                          <Badge variant={cf.recoveryRate >= 80 ? "success" : "warning"}>
                            {cf.recoveryRate}%
                          </Badge>
                        </TableCell>
                      </TableRow>

                      {showStudentsBreakdown && classStudents.length > 0 && (
                        <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                          <TableCell colSpan={colSpanCount} className="p-0">
                            <div className="px-6 py-2.5 border-t border-slate-200/70">
                              <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                                Alunos de {cf.className} ({classStudents.length})
                              </p>
                              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                                {classStudents.map((st, sIdx) => (
                                  <div
                                    key={`${cf.classId}-inline-st-${sIdx}`}
                                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px]"
                                  >
                                    <div className="min-w-0">
                                      <p className="font-semibold text-slate-900 truncate">
                                        {st.studentName}
                                      </p>
                                      <p className="text-[10px] text-slate-500 truncate">
                                        {st.paymentOrigin || "Asaas"} • {st.paidCount}/{st.invoicesCount} pagas
                                      </p>
                                    </div>
                                    <div className="text-right shrink-0">
                                      <span className="font-bold text-emerald-700 block">
                                        {formatCurrency(st.paidAmount || 0)}
                                      </span>
                                      {(st.pendingAmount || 0) > 0 && (
                                        <span className="text-[10px] text-slate-500 block">
                                          Aberto: {formatCurrency(st.pendingAmount || 0)}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Detalhamento por Aluno de Cada Turma */}
      {showStudentsBreakdown && (
        <div className="space-y-4">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-indigo-600" />
            Discriminação por Aluno nas Turmas Selecionadas
          </h3>

          <div className="grid gap-4">
            {filteredClasses.map((cls) => {
              const students = cls.studentsList || [];
              if (students.length === 0) return null;

              return (
                <Card key={`students-${cls.classId}`} className="border-slate-200">
                  <CardHeader className="py-3 px-4 bg-slate-50/80 border-b border-slate-200 flex flex-row items-center justify-between">
                    <div>
                      <p className="font-bold text-xs text-slate-900">{cls.className}</p>
                      <p className="text-[11px] text-slate-500">
                        {students.length} alunos vinculados nesta turma
                      </p>
                    </div>
                    <Badge variant="outline" className="text-xs bg-white">
                      Material Total: {formatCurrency(cls.totalMaterial)}
                    </Badge>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader className="bg-slate-50/40">
                        <TableRow className="text-xs">
                          <TableHead className="h-8">Aluno</TableHead>
                          <TableHead className="h-8">Responsável Legal</TableHead>
                          <TableHead className="h-8">Origem</TableHead>
                          <TableHead className="h-8 text-right">Mensalidade Curso</TableHead>
                          <TableHead className="h-8 text-right text-amber-800">Cota Material</TableHead>
                          <TableHead className="h-8 text-right text-emerald-700">Pago</TableHead>
                          <TableHead className="h-8 text-right text-slate-700">Em Aberto</TableHead>
                          <TableHead className="h-8 text-center">Parcelas</TableHead>
                          <TableHead className="h-8 text-center">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {students.map((st, idx) => (
                          <TableRow key={idx} className="text-xs hover:bg-slate-50/60">
                            <TableCell className="font-semibold text-slate-900 py-2">
                              {st.studentName}
                            </TableCell>
                            <TableCell className="text-slate-600 py-2">
                              {st.guardianName}
                            </TableCell>
                            <TableCell className="py-2">
                              <Badge
                                variant="outline"
                                className={`text-[10px] ${
                                  st.paymentOrigin?.includes("Externo")
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-blue-50 text-blue-700 border-blue-200"
                                }`}
                              >
                                {st.paymentOrigin || "Asaas"}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-right font-medium text-slate-800 py-2">
                              {formatCurrency(st.tuitionValue)}
                            </TableCell>
                            <TableCell className="text-right font-bold text-amber-700 py-2">
                              {formatCurrency(st.materialValue)}
                            </TableCell>
                            <TableCell className="text-right font-bold text-emerald-700 py-2">
                              {formatCurrency(st.paidAmount || 0)}
                            </TableCell>
                            <TableCell className="text-right font-medium text-slate-700 py-2">
                              {formatCurrency(st.pendingAmount || 0)}
                            </TableCell>
                            <TableCell className="text-center py-2">
                              <span className="font-semibold text-emerald-700">{st.paidCount}</span>
                              <span className="text-slate-400"> / {st.invoicesCount}</span>
                            </TableCell>
                            <TableCell className="text-center py-2">
                              <Badge
                                variant={st.pendingCount === 0 ? "success" : "secondary"}
                                className="text-[10px]"
                              >
                                {st.pendingCount === 0 ? "Em dia" : `${st.pendingCount} pendente(s)`}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Registros Detalhados de Recebíveis & Pagamentos Externos no Período */}
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="border-b border-slate-100 bg-slate-50/50 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-emerald-600" />
                Registros de Recebíveis & Pagamentos Externos ({filteredReceivables.length})
              </CardTitle>
              <CardDescription className="text-xs">
                Todos os lançamentos do período ({periodLabel}), incluindo recebíveis de <strong>Pagamento Externo</strong>, <strong>Balcão</strong> e <strong>Asaas</strong> (por vencimento ou data do pagamento).
              </CardDescription>
            </div>

            <div className="print:hidden flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "ALL", label: "Todos" },
                  { id: "EXTERNAL_PAYMENT", label: "Pagamento Externo" },
                  { id: "ASAAS", label: "Asaas" },
                  { id: "SCHOOL_DESK", label: "Balcão" },
                ] as const
              ).map((opt) => (
                <Button
                  key={opt.id}
                  type="button"
                  size="sm"
                  variant={originFilter === opt.id ? "default" : "outline"}
                  onClick={() => setOriginFilter(opt.id)}
                  className="h-7 px-2.5 text-[11px] cursor-pointer"
                >
                  {opt.label}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredReceivables.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Nenhum registro de recebível ou pagamento encontrado neste período e filtro.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
              <Table>
                <TableHeader className="bg-slate-50 sticky top-0 z-10">
                  <TableRow className="text-xs">
                    <TableHead>Aluno / Responsável</TableHead>
                    <TableHead>Turma</TableHead>
                    <TableHead>Parcela / Tipo</TableHead>
                    <TableHead>Origem & Forma</TableHead>
                    <TableHead className="text-center">Data Pagamento</TableHead>
                    <TableHead className="text-center">Vencimento</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead className="text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReceivables.map((rec) => {
                    const isExt = rec.gateway === "EXTERNAL_PAYMENT";
                    const isPaid = rec.status === "PAID";
                    return (
                      <TableRow key={rec.id} className="text-xs hover:bg-slate-50/70">
                        <TableCell className="py-2">
                          <p className="font-semibold text-slate-900">{rec.studentName}</p>
                          <p className="text-[11px] text-slate-500">{rec.guardianName}</p>
                        </TableCell>
                        <TableCell className="text-slate-700 py-2">{rec.className}</TableCell>
                        <TableCell className="py-2">
                          <span className="font-medium text-slate-800">
                            {rec.invoiceType === "MATERIAL"
                              ? "Material Didático"
                              : rec.invoiceType === "ENROLLMENT_FEE"
                              ? "Taxa Matrícula"
                              : `Mensalidade ${rec.installmentNumber}/${rec.totalInstallments}`}
                          </span>
                        </TableCell>
                        <TableCell className="py-2">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              isExt
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : rec.gateway === "SCHOOL_DESK"
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-blue-50 text-blue-700 border-blue-200"
                            }`}
                          >
                            {formatOriginLabel(rec.gateway)}
                          </Badge>
                          {rec.paymentMethod && (
                            <span className="block text-[10px] text-slate-500 mt-0.5">
                              {formatPaymentMethodLabel(rec.paymentMethod, rec.cardInstallments)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs py-2">
                          {rec.paidAt ? formatDate(rec.paidAt) : "-"}
                        </TableCell>
                        <TableCell className="text-center font-mono text-xs py-2">
                          {formatDate(rec.dueDate)}
                        </TableCell>
                        <TableCell className="text-right font-bold text-slate-900 py-2">
                          {formatCurrency(rec.finalAmount)}
                        </TableCell>
                        <TableCell className="text-center py-2">
                          <Badge
                            variant={
                              isPaid
                                ? "success"
                                : rec.status === "OVERDUE"
                                ? "destructive"
                                : "warning"
                            }
                            className="text-[10px]"
                          >
                            {isPaid ? "Quitado" : rec.status === "OVERDUE" ? "Em Atraso" : "A Vencer"}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
