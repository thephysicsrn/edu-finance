"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getEnrollmentFinancialSummaryAction,
  updateContractFinancialsAction,
  EnrollmentFinancialSummary,
} from "../actions/contract-financial.actions";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  DollarSign,
  X,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Check,
} from "lucide-react";

export interface ContractEnrollmentOption {
  id: string;
  enrollmentNumber?: string;
  status: string;
  className: string;
}

interface EditContractFinancialsModalProps {
  isOpen: boolean;
  onClose: () => void;
  studentName: string;
  enrollments: ContractEnrollmentOption[];
  onSuccess?: () => void;
}

export function EditContractFinancialsModal({
  isOpen,
  onClose,
  studentName,
  enrollments,
  onSuccess,
}: EditContractFinancialsModalProps) {
  const router = useRouter();
  const initialEnrollmentId =
    enrollments.find((e) => e.status === "ACTIVE")?.id || enrollments[0]?.id || "";

  const [selectedEnrollmentId, setSelectedEnrollmentId] = useState<string>(initialEnrollmentId);
  const [summary, setSummary] = useState<EnrollmentFinancialSummary | null>(null);
  const [loadingSummary, setLoadingSummary] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [resultFeedback, setResultFeedback] = useState<{
    message: string;
    warnings?: string[];
  } | null>(null);

  // Campos financeiros editáveis
  const [monthlyTuitionInput, setMonthlyTuitionInput] = useState<string>("0");
  const [discountMode, setDiscountMode] = useState<
    "UNTIL_DUE_VALUE" | "DISCOUNT_AMOUNT" | "PERCENTAGE"
  >("UNTIL_DUE_VALUE");
  const [priceUntilDueInput, setPriceUntilDueInput] = useState<string>("");
  const [discountAmountInput, setDiscountAmountInput] = useState<string>("0");
  const [discountPercentInput, setDiscountPercentInput] = useState<string>("0");
  const [discountReason, setDiscountReason] = useState<string>("");
  const [applyScope, setApplyScope] = useState<"PENDING_ONLY" | "PENDING_AND_OVERDUE">(
    "PENDING_ONLY"
  );
  const [keepMaterialShare, setKeepMaterialShare] = useState<boolean>(true);
  const [changeDueDay, setChangeDueDay] = useState<boolean>(false);
  const [newDueDay, setNewDueDay] = useState<number>(10);
  const [targetOpenInstallmentsCount, setTargetOpenInstallmentsCount] = useState<number>(1);

  useEffect(() => {
    if (!isOpen || !selectedEnrollmentId) return;
    let active = true;

    async function load() {
      setLoadingSummary(true);
      setError(null);
      setResultFeedback(null);

      const res = await getEnrollmentFinancialSummaryAction(selectedEnrollmentId);
      if (!active) return;

      if (res.success) {
        const d = res.data;
        setSummary(d);
        setMonthlyTuitionInput(String(d.currentMonthlyTuition));
        const currentUntilDue = Number(
          Math.max(0, d.currentMonthlyTuition - d.currentDiscountAmount).toFixed(2)
        );
        setPriceUntilDueInput(d.currentDiscountAmount > 0 ? String(currentUntilDue) : "");
        setDiscountAmountInput(String(d.currentDiscountAmount));
        const pct =
          d.currentMonthlyTuition > 0
            ? Number(((d.currentDiscountAmount / d.currentMonthlyTuition) * 100).toFixed(2))
            : 0;
        setDiscountPercentInput(String(pct));
        setDiscountReason(d.currentDiscountReason || "");
        setNewDueDay(d.currentDueDay || 10);
        setChangeDueDay(false);
        setApplyScope("PENDING_ONLY");
        setTargetOpenInstallmentsCount(Math.max(1, d.pendingCount));
      } else {
        setSummary(null);
        setError(res.error);
      }
      setLoadingSummary(false);
    }

    load();
    return () => {
      active = false;
    };
  }, [isOpen, selectedEnrollmentId]);

  if (!isOpen) return null;

  const monthlyTuition = Number(Math.max(0, Number(monthlyTuitionInput) || 0).toFixed(2));

  let computedDiscountAmount = 0;
  let computedFinalTuition = monthlyTuition;

  if (discountMode === "UNTIL_DUE_VALUE") {
    if (priceUntilDueInput !== "") {
      const parsedUntil = Number(priceUntilDueInput);
      if (!isNaN(parsedUntil) && parsedUntil >= 0) {
        computedFinalTuition = Number(Math.min(parsedUntil, monthlyTuition).toFixed(2));
        computedDiscountAmount = Number((monthlyTuition - computedFinalTuition).toFixed(2));
      }
    }
  } else if (discountMode === "DISCOUNT_AMOUNT") {
    const parsedDisc = Math.max(0, Number(discountAmountInput) || 0);
    computedDiscountAmount = Number(Math.min(parsedDisc, monthlyTuition).toFixed(2));
    computedFinalTuition = Number((monthlyTuition - computedDiscountAmount).toFixed(2));
  } else {
    const parsedPct = Math.min(100, Math.max(0, Number(discountPercentInput) || 0));
    computedDiscountAmount = Number(((monthlyTuition * parsedPct) / 100).toFixed(2));
    computedFinalTuition = Number((monthlyTuition - computedDiscountAmount).toFixed(2));
  }

  const effectiveDiscountPercent =
    monthlyTuition > 0
      ? Number(((computedDiscountAmount / monthlyTuition) * 100).toFixed(2))
      : 0;

  const affectedInvoices = (summary?.invoices || []).filter((inv) =>
    applyScope === "PENDING_AND_OVERDUE"
      ? inv.status === "PENDING" || inv.status === "OVERDUE"
      : inv.status === "PENDING"
  );

  const currentOpenCount = affectedInvoices.length;
  const effectiveTargetCount = Math.max(1, targetOpenInstallmentsCount);
  const isInstallmentCountChanged = effectiveTargetCount !== currentOpenCount;
  const keptInvoices = affectedInvoices.slice(0, effectiveTargetCount);
  const removedInvoices =
    effectiveTargetCount < currentOpenCount ? affectedInvoices.slice(effectiveTargetCount) : [];
  const addedCount =
    effectiveTargetCount > currentOpenCount ? effectiveTargetCount - currentOpenCount : 0;

  // Prévia das novas parcelas que serão criadas caso o parcelamento aumente
  const previewAddedRows = (() => {
    if (addedCount <= 0 || !summary) return [];
    const maxNum = (summary.invoices || []).reduce(
      (max, inv) => Math.max(max, inv.installmentNumber || 0),
      0
    );
    const lastDue =
      keptInvoices[keptInvoices.length - 1]?.dueDate ||
      summary.invoices[summary.invoices.length - 1]?.dueDate ||
      new Date().toISOString().split("T")[0];
    const [baseY, baseM] = String(lastDue).split("-").map(Number);
    const dueD = changeDueDay ? newDueDay : summary.currentDueDay || 10;
    const rows: Array<{ installmentNumber: number; dueDate: string }> = [];
    for (let i = 0; i < addedCount; i++) {
      const d = new Date(baseY || new Date().getFullYear(), (baseM || 1) - 1 + (i + 1), 1);
      rows.push({
        installmentNumber: maxNum + i + 1,
        dueDate: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          Math.min(28, Math.max(1, dueD))
        ).padStart(2, "0")}`,
      });
    }
    return rows;
  })();

  const isExternalOnly =
    Boolean(summary?.invoices.length) &&
    summary!.invoices.every((inv) => inv.gateway === "EXTERNAL_PAYMENT");

  const affectedAsaasCount = affectedInvoices.filter(
    (inv) =>
      Boolean(inv.gatewayInvoiceId) &&
      (inv.gatewayInvoiceId!.startsWith("pay_") || inv.gatewayInvoiceId!.startsWith("sub_"))
  ).length;

  const hasMaterialShareOnOpen = affectedInvoices.some((inv) => inv.materialAmount > 0);
  const sampleMaterialShare = keepMaterialShare
    ? affectedInvoices.find((inv) => inv.materialAmount > 0)?.materialAmount || 0
    : 0;

  const projectedOpenTotal = Number(
    (
      keptInvoices.reduce(
        (sum, inv) => sum + computedFinalTuition + (keepMaterialShare ? inv.materialAmount : 0),
        0
      ) +
      addedCount * computedFinalTuition
    ).toFixed(2)
  );

  async function handleSaveAndSync() {
    if (!summary || submitting) return;
    setSubmitting(true);
    setError(null);
    setResultFeedback(null);

    try {
      const res = await updateContractFinancialsAction({
        enrollmentId: summary.enrollmentId,
        monthlyTuition,
        discountAmount: computedDiscountAmount,
        discountReason: discountReason.trim() || null,
        applyScope,
        keepMaterialShare,
        changeDueDay,
        newDueDay: changeDueDay ? newDueDay : undefined,
        changeInstallmentsCount: isInstallmentCountChanged,
        targetOpenInstallmentsCount: isInstallmentCountChanged ? effectiveTargetCount : undefined,
      });

      if (res.success) {
        setResultFeedback({
          message: res.message || "Valores financeiros atualizados com sucesso!",
          warnings: res.warnings,
        });
        // Recarrega resumo atualizado do banco
        const refreshed = await getEnrollmentFinancialSummaryAction(summary.enrollmentId);
        if (refreshed.success) {
          setSummary(refreshed.data);
          const nextOpen =
            applyScope === "PENDING_AND_OVERDUE"
              ? refreshed.data.pendingCount + refreshed.data.overdueCount
              : refreshed.data.pendingCount;
          setTargetOpenInstallmentsCount(Math.max(1, nextOpen));
        }
        router.refresh();
      } else {
        setError(res.error || "Não foi possível atualizar os valores do contrato.");
      }
    } catch (err: any) {
      setError(err?.message || "Erro inesperado ao sincronizar com o Asaas.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 animate-in fade-in duration-150 overflow-y-auto">
      <Card className="w-full max-w-2xl my-8 shadow-2xl border-slate-200">
        <CardHeader className="flex flex-row items-start justify-between pb-3 border-b border-slate-100">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="h-5 w-5 text-emerald-600" />
                Alterar Valores Financeiros do Contrato
              </CardTitle>
              <Badge
                variant="outline"
                className="text-[10px] bg-indigo-50 text-indigo-700 border-indigo-200 gap-1"
              >
                <ShieldCheck className="h-3 w-3" />
                Restrito a Administradores
              </Badge>
            </div>
            <CardDescription className="text-xs">
              Aluno: <strong className="text-slate-700">{studentName}</strong> — Alterações em mensalidade e desconto são sincronizadas automaticamente com o <strong>Asaas</strong> (novo PIX e boleto).
            </CardDescription>
          </div>
          <button
            type="button"
            onClick={() => {
              if (resultFeedback && onSuccess) {
                onSuccess();
              } else {
                onClose();
              }
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </CardHeader>

        <CardContent
          className="space-y-5 pt-4 text-xs max-h-[78vh] overflow-y-auto"
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.target as HTMLElement)?.tagName === "INPUT") {
              e.preventDefault();
            }
          }}
        >
          {/* Seletor de Contrato (quando o aluno possui múltiplos cursos/matrículas) */}
          {enrollments.length > 1 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
              <Label htmlFor="contractSelect" className="text-xs font-bold text-slate-800 block mb-1">
                Selecione o Contrato / Turma para alterar:
              </Label>
              <select
                id="contractSelect"
                value={selectedEnrollmentId}
                onChange={(e) => setSelectedEnrollmentId(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800"
              >
                {enrollments.map((en) => (
                  <option key={en.id} value={en.id}>
                    {en.enrollmentNumber || "MAT"} — {en.className} ({en.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {resultFeedback && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
              <div className="flex items-start gap-2 font-semibold text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{resultFeedback.message}</span>
              </div>
              {resultFeedback.warnings && resultFeedback.warnings.length > 0 && (
                <div className="pt-2 border-t border-emerald-200/80 space-y-1 text-[11px] text-amber-900">
                  {resultFeedback.warnings.map((w, i) => (
                    <p key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}

          {loadingSummary ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
              <span>Carregando parcelas e vínculos do contrato...</span>
            </div>
          ) : summary ? (
            <>
              {/* Resumo do Contrato Atual */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-900 text-sm">
                    {summary.courseName} — {summary.className}
                  </p>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Contrato {summary.enrollmentNumber} • Valor base do curso:{" "}
                    {formatCurrency(summary.courseBasePrice)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Badge variant="warning" className="text-[10px]">
                    {summary.pendingCount} pendente(s)
                  </Badge>
                  {summary.overdueCount > 0 && (
                    <Badge variant="destructive" className="text-[10px]">
                      {summary.overdueCount} vencida(s)
                    </Badge>
                  )}
                  <Badge variant="success" className="text-[10px]">
                    {summary.paidCount} paga(s) (intocadas)
                  </Badge>
                  {summary.asaasLinkedPendingCount > 0 && (
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-blue-50 text-blue-700 border-blue-200"
                    >
                      {summary.asaasLinkedPendingCount} no Asaas
                    </Badge>
                  )}
                </div>
              </div>

              {/* Valor da Mensalidade + Parcelamento + Motivo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <Label htmlFor="contractMonthlyFee" className="text-xs font-bold text-slate-800">
                    Mensalidade Nominal (R$) *
                  </Label>
                  <Input
                    id="contractMonthlyFee"
                    type="number"
                    min={0}
                    step="0.01"
                    value={monthlyTuitionInput}
                    onChange={(e) => setMonthlyTuitionInput(e.target.value)}
                    className="mt-1 h-9 font-bold text-indigo-950"
                  />
                  <span className="text-[10px] text-slate-400">
                    Valor integral (após o vencimento)
                  </span>
                </div>

                <div>
                  <Label htmlFor="contractInstallments" className="text-xs font-bold text-slate-800">
                    Parcelamento (Em Aberto) *
                  </Label>
                  <select
                    id="contractInstallments"
                    value={targetOpenInstallmentsCount}
                    onChange={(e) => setTargetOpenInstallmentsCount(Number(e.target.value))}
                    className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-bold text-indigo-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n}x {n === currentOpenCount ? "(Atual)" : ""} —{" "}
                        {formatCurrency(computedFinalTuition)}/mês
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] block mt-0.5 font-medium">
                    {addedCount > 0 ? (
                      <span className="text-emerald-700">
                        +{addedCount} nova(s) parcela(s) {!isExternalOnly ? "criada(s) no Asaas" : ""}
                      </span>
                    ) : removedInvoices.length > 0 ? (
                      <span className="text-rose-600">
                        -{removedInvoices.length} parcela(s) cancelada(s){" "}
                        {!isExternalOnly ? "no Asaas" : ""}
                      </span>
                    ) : (
                      <span className="text-slate-400">
                        Total em aberto: {formatCurrency(projectedOpenTotal)}
                      </span>
                    )}
                  </span>
                </div>

                <div>
                  <Label htmlFor="contractReason" className="text-xs font-bold text-slate-800">
                    Motivo / Justificativa
                  </Label>
                  <Input
                    id="contractReason"
                    placeholder="Ex: Renegociação, bolsa, novo parcelamento..."
                    maxLength={250}
                    value={discountReason}
                    onChange={(e) => setDiscountReason(e.target.value)}
                    className="mt-1 h-9 text-xs"
                  />
                  <span className="text-[10px] text-slate-400">
                    Salvo no histórico das faturas
                  </span>
                </div>
              </div>

              {/* Desconto de Pontualidade */}
              <div className="p-4 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/60 via-white to-emerald-50/40 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4 text-indigo-600" />
                    <span className="font-bold text-slate-900">
                      Desconto de Pontualidade (Até o Vencimento)
                    </span>
                  </div>
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountMode("UNTIL_DUE_VALUE");
                        setPriceUntilDueInput(
                          computedDiscountAmount > 0 ? String(computedFinalTuition) : ""
                        );
                      }}
                      className={`px-2 py-1 rounded font-semibold ${
                        discountMode === "UNTIL_DUE_VALUE"
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      Valor até Venc. (R$)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountMode("DISCOUNT_AMOUNT");
                        setDiscountAmountInput(String(computedDiscountAmount));
                      }}
                      className={`px-2 py-1 rounded font-semibold ${
                        discountMode === "DISCOUNT_AMOUNT"
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      Abatimento (R$)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountMode("PERCENTAGE");
                        setDiscountPercentInput(String(effectiveDiscountPercent));
                      }}
                      className={`px-2 py-1 rounded font-semibold ${
                        discountMode === "PERCENTAGE"
                          ? "bg-white text-indigo-700 shadow-xs"
                          : "text-slate-600"
                      }`}
                    >
                      Porcentagem (%)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                  <div className="sm:col-span-5">
                    {discountMode === "UNTIL_DUE_VALUE" && (
                      <>
                        <Label className="text-xs font-semibold text-slate-700">
                          Valor com Desconto até Vencimento (R$)
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={priceUntilDueInput}
                          onChange={(e) => setPriceUntilDueInput(e.target.value)}
                          placeholder={`Sem desconto (${monthlyTuition})`}
                          className="mt-1 h-9 bg-white font-bold text-indigo-900"
                        />
                        <span className="text-[10px] text-slate-500">
                          Deixe em branco para cobrar valor integral sem desconto.
                        </span>
                      </>
                    )}

                    {discountMode === "DISCOUNT_AMOUNT" && (
                      <>
                        <Label className="text-xs font-semibold text-slate-700">
                          Desconto em Reais até Vencimento (R$)
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          value={discountAmountInput}
                          onChange={(e) => setDiscountAmountInput(e.target.value)}
                          className="mt-1 h-9 bg-white font-bold text-indigo-900"
                        />
                      </>
                    )}

                    {discountMode === "PERCENTAGE" && (
                      <>
                        <Label className="text-xs font-semibold text-slate-700">
                          Desconto Percentual até Vencimento (%)
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          value={discountPercentInput}
                          onChange={(e) => setDiscountPercentInput(e.target.value)}
                          className="mt-1 h-9 bg-white font-bold text-indigo-900"
                        />
                      </>
                    )}
                  </div>

                  {/* Prévia Visual: Até Vencimento vs Após Vencimento */}
                  <div className="sm:col-span-7 grid grid-cols-2 gap-2">
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[10px] font-bold uppercase text-emerald-800 flex items-center gap-1">
                        <Check className="h-3 w-3" />
                        Até Vencimento:
                      </span>
                      <p className="text-base font-black text-emerald-700">
                        {formatCurrency(computedFinalTuition + sampleMaterialShare)}
                      </p>
                      <span className="text-[10px] text-emerald-700/80 block">
                        {computedDiscountAmount > 0
                          ? `Desc. ${formatCurrency(computedDiscountAmount)} (${effectiveDiscountPercent}%)`
                          : "Sem desconto"}
                      </span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold uppercase text-slate-600">
                        Após Vencimento:
                      </span>
                      <p className="text-base font-black text-slate-800">
                        {formatCurrency(monthlyTuition + sampleMaterialShare)}
                      </p>
                      <span className="text-[10px] text-rose-600 block">
                        Valor cheio (+2% multa)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Opções de Escopo e Dia de Vencimento */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                  <Label className="text-xs font-bold text-slate-800 block">
                    Quais parcelas atualizar?
                  </Label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                    <input
                      type="radio"
                      name="applyScopeRadio"
                      checked={applyScope === "PENDING_ONLY"}
                      onChange={() => {
                        setApplyScope("PENDING_ONLY");
                        setTargetOpenInstallmentsCount(Math.max(1, summary.pendingCount));
                      }}
                      className="text-indigo-600"
                    />
                    <span>
                      Somente a vencer / pendentes ({summary.pendingCount})
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
                    <input
                      type="radio"
                      name="applyScopeRadio"
                      checked={applyScope === "PENDING_AND_OVERDUE"}
                      onChange={() => {
                        setApplyScope("PENDING_AND_OVERDUE");
                        setTargetOpenInstallmentsCount(
                          Math.max(1, summary.pendingCount + summary.overdueCount)
                        );
                      }}
                      className="text-indigo-600"
                    />
                    <span>
                      Pendentes + vencidas em aberto ({summary.pendingCount + summary.overdueCount})
                    </span>
                  </label>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={changeDueDay}
                      onChange={(e) => setChangeDueDay(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span>Alterar dia de vencimento</span>
                  </label>

                  {changeDueDay && (
                    <select
                      value={newDueDay}
                      onChange={(e) => setNewDueDay(Number(e.target.value))}
                      className="w-full h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold"
                    >
                      {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                        <option key={d} value={d}>
                          Todo dia {String(d).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                  )}

                  {hasMaterialShareOnOpen && (
                    <label className="flex items-center gap-2 cursor-pointer text-[11px] text-amber-900 pt-1">
                      <input
                        type="checkbox"
                        checked={keepMaterialShare}
                        onChange={(e) => setKeepMaterialShare(e.target.checked)}
                        className="rounded border-slate-300 text-amber-600"
                      />
                      <span>Manter cota de material diluído nas parcelas</span>
                    </label>
                  )}
                </div>
              </div>

              {/* Prévia das Parcelas Impactadas */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 text-xs">
                    Resumo do Parcelamento: {effectiveTargetCount} parcela(s) em aberto ({formatCurrency(projectedOpenTotal)})
                  </span>
                  <span className="text-[11px] text-blue-700 font-semibold">
                    {affectedAsaasCount > 0 || (!isExternalOnly && addedCount > 0)
                      ? `Sincronização Asaas ativa (${keptInvoices.length} atualizada${
                          addedCount > 0 ? `, +${addedCount} nova` : ""
                        }${removedInvoices.length > 0 ? `, -${removedInvoices.length} cancelada` : ""})`
                      : "Sem cobranças Asaas pendentes"}
                  </span>
                </div>
                {keptInvoices.length === 0 && previewAddedRows.length === 0 && removedInvoices.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 text-xs">
                    Nenhuma mensalidade em aberto no escopo selecionado. Apenas os parâmetros da matrícula serão atualizados.
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {keptInvoices.map((inv) => {
                      const mat = keepMaterialShare ? inv.materialAmount : 0;
                      const previewNewFinal = Number((computedFinalTuition + mat).toFixed(2));
                      const totalAfter = summary.paidCount + effectiveTargetCount;
                      return (
                        <div
                          key={inv.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-white"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-600">
                              {inv.installmentNumber}/{totalAfter}
                            </span>
                            <span className="text-slate-500">{formatDate(inv.dueDate)}</span>
                            {inv.gatewayInvoiceId && (
                              <Badge
                                variant="outline"
                                className="text-[9px] py-0 px-1.5 bg-blue-50 text-blue-700 border-blue-200 font-mono"
                              >
                                Asaas
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            <span className="text-slate-400 line-through">
                              {formatCurrency(inv.finalAmount)}
                            </span>
                            <span className="font-bold text-emerald-700">
                              → {formatCurrency(previewNewFinal)}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    {previewAddedRows.map((row) => {
                      const totalAfter = summary.paidCount + effectiveTargetCount;
                      return (
                        <div
                          key={`new-inst-${row.installmentNumber}`}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-emerald-50/60"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-800">
                              {row.installmentNumber}/{totalAfter}
                            </span>
                            <span className="text-emerald-800">{formatDate(row.dueDate)}</span>
                            <Badge
                              variant="outline"
                              className="text-[9px] py-0 px-1.5 bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold"
                            >
                              {isExternalOnly ? "+ Nova parcela" : "+ Nova no Asaas"}
                            </Badge>
                          </div>
                          <span className="font-mono font-bold text-emerald-800">
                            {formatCurrency(computedFinalTuition)}
                          </span>
                        </div>
                      );
                    })}

                    {removedInvoices.map((inv) => (
                      <div
                        key={`rem-inst-${inv.id}`}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-rose-50/70"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-rose-700 line-through">
                            {inv.installmentNumber}/{inv.totalInstallments}
                          </span>
                          <span className="text-rose-700 line-through">{formatDate(inv.dueDate)}</span>
                          <Badge
                            variant="outline"
                            className="text-[9px] py-0 px-1.5 bg-rose-100 text-rose-800 border-rose-300 font-semibold"
                          >
                            {inv.gatewayInvoiceId ? "Será cancelada no Asaas" : "Será removida"}
                          </Badge>
                        </div>
                        <span className="font-mono text-rose-600 line-through">
                          {formatCurrency(inv.finalAmount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {/* Ações */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (resultFeedback && onSuccess) {
                  onSuccess();
                } else {
                  onClose();
                }
              }}
              disabled={submitting}
              className="text-xs"
            >
              {resultFeedback ? "Concluir e Fechar" : "Cancelar"}
            </Button>
            {summary && (
              <Button
                type="button"
                size="sm"
                onClick={handleSaveAndSync}
                disabled={submitting || loadingSummary}
                className="text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Sincronizando com Asaas...
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Salvar e Sincronizar com Asaas
                  </>
                )}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
