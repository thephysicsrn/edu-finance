"use server";

import { db } from "@/db";
import { enrollments, invoices, payments } from "@/db/schema";
import { eq, asc, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { canEditContractFinancials } from "@/lib/permissions";
import { AsaasService, AsaasAccount } from "@/modules/financial/services/asaas.service";
import { BillingGatewayService } from "@/modules/financial/services/billing-gateway.service";

export interface ContractInvoicePreview {
  id: string;
  installmentNumber: number;
  totalInstallments: number;
  invoiceType: string;
  dueDate: string;
  status: string;
  amount: number;
  discountAmount: number;
  finalAmount: number;
  tuitionAmount: number;
  materialAmount: number;
  gateway: string;
  gatewayInvoiceId: string | null;
}

export interface EnrollmentFinancialSummary {
  enrollmentId: string;
  enrollmentNumber: string;
  status: string;
  studentName: string;
  courseName: string;
  className: string;
  courseBasePrice: number;
  currentMonthlyTuition: number;
  currentDiscountAmount: number;
  currentDiscountPercentage: number;
  currentDiscountReason: string;
  currentDueDay: number;
  materialFee: number;
  pendingCount: number;
  overdueCount: number;
  paidCount: number;
  asaasLinkedPendingCount: number;
  invoices: ContractInvoicePreview[];
}

function resolveAsaasAccount(gateway?: string | null): AsaasAccount {
  return gateway && gateway.toUpperCase().includes("PARTNER") ? "PARTNER" : "CALL";
}

/**
 * Busca os dados financeiros consolidados de uma matrícula para edição administrativa (exceto Secretaria).
 */
export async function getEnrollmentFinancialSummaryAction(
  enrollmentId: string
): Promise<{ success: true; data: EnrollmentFinancialSummary } | { success: false; error: string }> {
  try {
    const session = await auth();
    if (!session?.user || !canEditContractFinancials(session.user.role)) {
      return {
        success: false,
        error:
          "Acesso negado: apenas usuários administrativos (exceto Secretaria) podem alterar valores financeiros do contrato.",
      };
    }

    const parsedId = z.string().uuid("ID da matrícula inválido.").safeParse(enrollmentId);
    if (!parsedId.success) {
      return { success: false, error: "ID da matrícula inválido." };
    }

    const enrollment = await db.query.enrollments.findFirst({
      where: eq(enrollments.id, parsedId.data),
      with: {
        student: true,
        class: {
          with: {
            course: true,
          },
        },
        invoices: {
          orderBy: [asc(invoices.installmentNumber), asc(invoices.dueDate)],
        },
      },
    });

    if (!enrollment) {
      return { success: false, error: "Matrícula não encontrada." };
    }

    const allInvoices = enrollment.invoices || [];
    const tuitionInvoices = allInvoices.filter((inv) => inv.invoiceType === "TUITION");
    const referenceInvoice =
      tuitionInvoices.find((inv) => inv.status === "PENDING") ||
      tuitionInvoices.find((inv) => inv.status === "OVERDUE") ||
      tuitionInvoices[0];

    const courseBasePrice = Number(enrollment.class?.course?.basePrice || 0);
    let currentMonthlyTuition = courseBasePrice;
    let currentDiscountAmount = 0;
    let currentDueDay = 10;

    if (referenceInvoice) {
      const refAmount = Number(referenceInvoice.amount || 0);
      const refMat = Number(referenceInvoice.materialAmount || 0);
      const refDisc = Number(referenceInvoice.discountAmount || 0);
      currentMonthlyTuition = Number(Math.max(0, refAmount - refMat).toFixed(2));
      currentDiscountAmount = Number(Math.max(0, refDisc).toFixed(2));

      const dayPart = Number(String(referenceInvoice.dueDate).split("-")[2]);
      if (dayPart >= 1 && dayPart <= 28) {
        currentDueDay = dayPart;
      }
    }

    const pendingTuition = tuitionInvoices.filter((inv) => inv.status === "PENDING");
    const overdueTuition = tuitionInvoices.filter((inv) => inv.status === "OVERDUE");
    const paidTuition = tuitionInvoices.filter((inv) => inv.status === "PAID");
    const asaasLinkedPendingCount = [...pendingTuition, ...overdueTuition].filter(
      (inv) =>
        Boolean(inv.gatewayInvoiceId) &&
        (inv.gatewayInvoiceId!.startsWith("pay_") || inv.gatewayInvoiceId!.startsWith("sub_"))
    ).length;

    return {
      success: true,
      data: {
        enrollmentId: enrollment.id,
        enrollmentNumber: enrollment.enrollmentNumber,
        status: enrollment.status,
        studentName: enrollment.student?.fullName || "Aluno",
        courseName: enrollment.class?.course?.name || "Curso",
        className: enrollment.class?.name || "Turma",
        courseBasePrice,
        currentMonthlyTuition,
        currentDiscountAmount,
        currentDiscountPercentage: Number(enrollment.discountPercentage || 0),
        currentDiscountReason: enrollment.discountReason || "",
        currentDueDay,
        materialFee: Number(enrollment.materialFee || 0),
        pendingCount: pendingTuition.length,
        overdueCount: overdueTuition.length,
        paidCount: paidTuition.length,
        asaasLinkedPendingCount,
        invoices: tuitionInvoices.map((inv) => ({
          id: inv.id,
          installmentNumber: inv.installmentNumber,
          totalInstallments: inv.totalInstallments,
          invoiceType: inv.invoiceType,
          dueDate: inv.dueDate,
          status: inv.status,
          amount: Number(inv.amount || 0),
          discountAmount: Number(inv.discountAmount || 0),
          finalAmount: Number(inv.finalAmount || 0),
          tuitionAmount: Number(inv.tuitionAmount || 0),
          materialAmount: Number(inv.materialAmount || 0),
          gateway: inv.gateway,
          gatewayInvoiceId: inv.gatewayInvoiceId,
        })),
      },
    };
  } catch (error: any) {
    console.error("[getEnrollmentFinancialSummaryAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao carregar dados financeiros do contrato.",
    };
  }
}

const updateContractFinancialsSchema = z
  .object({
    enrollmentId: z.string().uuid("ID da matrícula inválido."),
    monthlyTuition: z.coerce
      .number()
      .min(0, "Valor da mensalidade não pode ser negativo."),
    discountAmount: z.coerce
      .number()
      .min(0, "Valor do desconto não pode ser negativo.")
      .default(0),
    discountReason: z.string().max(250).optional().nullable(),
    applyScope: z
      .enum(["PENDING_ONLY", "PENDING_AND_OVERDUE"])
      .default("PENDING_ONLY"),
    keepMaterialShare: z.boolean().default(true),
    changeDueDay: z.boolean().default(false),
    newDueDay: z.coerce.number().int().min(1).max(28).optional(),
    changeInstallmentsCount: z.boolean().default(false),
    targetOpenInstallmentsCount: z.coerce.number().int().min(1).max(24).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.discountAmount > data.monthlyTuition) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O desconto não pode ser maior que o valor da mensalidade.",
        path: ["discountAmount"],
      });
    }
    if (data.changeDueDay && (!data.newDueDay || data.newDueDay < 1 || data.newDueDay > 28)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe um dia de vencimento válido entre 1 e 28.",
        path: ["newDueDay"],
      });
    }
    if (
      data.changeInstallmentsCount &&
      (!data.targetOpenInstallmentsCount ||
        data.targetOpenInstallmentsCount < 1 ||
        data.targetOpenInstallmentsCount > 24)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe uma quantidade de parcelas entre 1 e 24.",
        path: ["targetOpenInstallmentsCount"],
      });
    }
  });

export type UpdateContractFinancialsInput = z.infer<typeof updateContractFinancialsSchema>;

export interface UpdateContractFinancialsResult {
  success: boolean;
  message?: string;
  error?: string;
  updatedInvoicesCount?: number;
  createdInvoicesCount?: number;
  cancelledInvoicesCount?: number;
  asaasSyncedCount?: number;
  warnings?: string[];
}

/**
 * Atualiza mensalidade, desconto de pontualidade (e opcionalmente dia de vencimento) das faturas
 * em aberto de um contrato, sincronizando automaticamente com a API v3 do Asaas (cobranças e assinaturas).
 * Permissão estrita: apenas ADMIN (bloqueado para SECRETARY, TEACHER e GUARDIAN).
 */
export async function updateContractFinancialsAction(
  rawInput: UpdateContractFinancialsInput
): Promise<UpdateContractFinancialsResult> {
  try {
    const session = await auth();
    if (!session?.user || !canEditContractFinancials(session.user.role)) {
      return {
        success: false,
        error:
          "Acesso negado: apenas usuários administrativos (exceto Secretaria) podem alterar valores financeiros do contrato.",
      };
    }

    const parsed = updateContractFinancialsSchema.safeParse(rawInput);
    if (!parsed.success) {
      const msgs = parsed.error.issues.map((i) => i.message);
      return {
        success: false,
        error: msgs.join(" • ") || "Parâmetros inválidos para atualização financeira.",
      };
    }

    const data = parsed.data;
    const monthlyTuition = Number(data.monthlyTuition.toFixed(2));
    const effectiveDiscount = Number(Math.min(data.discountAmount, monthlyTuition).toFixed(2));
    const effectiveDiscountPercent =
      monthlyTuition > 0
        ? Number(((effectiveDiscount / monthlyTuition) * 100).toFixed(2))
        : 0;

    const enrollment = await db.query.enrollments.findFirst({
      where: eq(enrollments.id, data.enrollmentId),
      with: {
        student: {
          with: {
            guardian: true,
          },
        },
        class: {
          with: {
            course: true,
          },
        },
        invoices: {
          orderBy: [asc(invoices.installmentNumber), asc(invoices.dueDate)],
        },
      },
    });

    if (!enrollment) {
      return { success: false, error: "Matrícula não encontrada." };
    }

    const allowedStatuses =
      data.applyScope === "PENDING_AND_OVERDUE" ? ["PENDING", "OVERDUE"] : ["PENDING"];

    const allTuitionInvoices = (enrollment.invoices || []).filter(
      (inv) => inv.invoiceType === "TUITION"
    );
    const paidTuitionInvoices = allTuitionInvoices.filter((inv) => inv.status === "PAID");
    const targetInvoices = allTuitionInvoices.filter((inv) =>
      allowedStatuses.includes(inv.status)
    );

    const courseName = enrollment.class?.course?.name || "Curso";
    const actorName = session.user.name || session.user.email || "Administrador";
    const todayStr = new Date().toISOString().split("T")[0];

    const warnings: string[] = [];
    let updatedInvoicesCount = 0;
    let createdInvoicesCount = 0;
    let cancelledInvoicesCount = 0;
    let asaasSyncedCount = 0;

    // 1. Atualiza primeiro os metadados financeiros na matrícula (desconto/motivo)
    const reasonText =
      data.discountReason?.trim() ||
      (effectiveDiscount > 0 ? "Desconto de Pontualidade (Ajustado pela Administração)" : null);

    await db
      .update(enrollments)
      .set({
        discountPercentage: effectiveDiscountPercent.toFixed(2),
        discountReason: reasonText,
        updatedAt: new Date(),
      })
      .where(eq(enrollments.id, enrollment.id));

    const desiredOpenCount =
      data.changeInstallmentsCount && data.targetOpenInstallmentsCount
        ? data.targetOpenInstallmentsCount
        : targetInvoices.length;

    if (targetInvoices.length === 0 && desiredOpenCount === 0) {
      revalidatePath("/academic/students");
      revalidatePath("/financial/invoices");
      revalidatePath("/financial/defaulters");
      revalidatePath("/financial/cashflow");
      revalidatePath("/portal-do-responsavel");
      revalidatePath(`/academic/enrollments/${enrollment.id}/carne`);

      return {
        success: true,
        updatedInvoicesCount: 0,
        createdInvoicesCount: 0,
        cancelledInvoicesCount: 0,
        asaasSyncedCount: 0,
        warnings: [
          "Os parâmetros da matrícula foram atualizados, mas não havia mensalidades em aberto no escopo selecionado para sincronizar.",
        ],
        message: "Parâmetros do contrato salvos (nenhuma mensalidade em aberto foi alterada).",
      };
    }

    // Divide parcelas alvo entre mantidas (atualizadas) e excedentes (se houver redução de parcelamento)
    const invoicesToKeep = targetInvoices.slice(0, desiredOpenCount);
    const invoicesToRemove =
      desiredOpenCount < targetInvoices.length ? targetInvoices.slice(desiredOpenCount) : [];
    const extraToCreateCount =
      desiredOpenCount > targetInvoices.length ? desiredOpenCount - targetInvoices.length : 0;

    const newTotalInstallments = Math.max(
      1,
      paidTuitionInvoices.length + desiredOpenCount
    );

    // Determina a conta Asaas predominante e se o contrato usa Asaas
    const referenceInvoice =
      targetInvoices[0] || paidTuitionInvoices[0] || allTuitionInvoices[0];
    const primaryAccount = resolveAsaasAccount(referenceInvoice?.gateway);
    const isExternalOnlyContract =
      allTuitionInvoices.length > 0 &&
      allTuitionInvoices.every((inv) => inv.gateway === "EXTERNAL_PAYMENT");
    const isSubscriptionContract = targetInvoices.some((inv) =>
      inv.gatewayInvoiceId?.startsWith("sub_")
    );
    const baseSubscriptionId = isSubscriptionContract
      ? targetInvoices
          .find((inv) => inv.gatewayInvoiceId?.startsWith("sub_"))
          ?.gatewayInvoiceId?.replace(/_\d+$/, "") || null
      : null;

    // Dia de vencimento base para novas parcelas
    const inferredDueDay =
      data.changeDueDay && data.newDueDay
        ? data.newDueDay
        : Number(String(referenceInvoice?.dueDate || "2026-01-10").split("-")[2]) || 10;
    const safeDueDay = Math.min(28, Math.max(1, inferredDueDay));

    // Controle para assinaturas recorrentes (sub_...) serem atualizadas uma única vez no Asaas
    const updatedSubscriptions = new Map<string, { ok: boolean; error?: string }>();

    // 2. Processa cada fatura MANTIDA: sincroniza com Asaas (quando vinculada) e grava no banco
    for (const inv of invoicesToKeep) {
      const matShare = data.keepMaterialShare ? Number(inv.materialAmount || 0) : 0;
      const newTuitionAfterDiscount = Number((monthlyTuition - effectiveDiscount).toFixed(2));
      const newNominalTotal = Number((monthlyTuition + matShare).toFixed(2));
      const newFinalTotal = Number((newTuitionAfterDiscount + matShare).toFixed(2));

      let targetDueDate = inv.dueDate;
      if (data.changeDueDay && data.newDueDay) {
        const [y, m] = String(inv.dueDate).split("-");
        if (y && m) {
          const candidateDueDate = `${y}-${m}-${String(data.newDueDay).padStart(2, "0")}`;
          // Evita jogar uma parcela pendente futura para o passado no Asaas
          if (candidateDueDate >= todayStr || inv.status === "OVERDUE") {
            targetDueDate = candidateDueDate;
          }
        }
      }

      const account = resolveAsaasAccount(inv.gateway);
      const gwId = inv.gatewayInvoiceId?.trim() || "";

      let refreshedPixCopia = inv.pixCopiaECola;
      let refreshedPixQr = inv.pixQrCodeUrl;
      let refreshedBarcode = inv.barcode;
      let refreshedPaymentUrl = inv.gatewayPaymentUrl;
      let syncedWithAsaas = false;

      // Caso A: Assinatura recorrente no Asaas (sub_..._N)
      if (gwId.startsWith("sub_")) {
        const baseSubId = gwId.replace(/_\d+$/, "");
        if (!updatedSubscriptions.has(baseSubId)) {
          if (!AsaasService.isConfigured(account)) {
            updatedSubscriptions.set(baseSubId, {
              ok: false,
              error: `Chave Asaas (${account}) não configurada no servidor.`,
            });
          } else {
            try {
              await AsaasService.updateSubscription(
                baseSubId,
                {
                  value: newFinalTotal,
                  maxPayments: data.changeInstallmentsCount ? newTotalInstallments : undefined,
                  updatePendingPayments: true,
                },
                account
              );
              updatedSubscriptions.set(baseSubId, { ok: true });
            } catch (subErr: any) {
              updatedSubscriptions.set(baseSubId, {
                ok: false,
                error: subErr?.message || "Erro ao atualizar assinatura no Asaas.",
              });
            }
          }
        }

        const subStatus = updatedSubscriptions.get(baseSubId)!;
        if (!subStatus.ok) {
          warnings.push(
            `Parcela ${inv.installmentNumber}/${inv.totalInstallments}: falha ao sincronizar assinatura ${baseSubId} no Asaas (${subStatus.error}). Parcela mantida sem alteração.`
          );
          continue;
        }
        syncedWithAsaas = true;
      } else if (gwId.startsWith("pay_")) {
        // Caso B: Cobrança individual no Asaas (pay_...)
        const isInstallmentSubRow = /_\d+$/.test(gwId);
        if (isInstallmentSubRow) {
          warnings.push(
            `Parcela ${inv.installmentNumber}/${inv.totalInstallments}: parcelamento de cartão (${gwId}) já faturado não pode ser editado individualmente no Asaas.`
          );
          continue;
        }

        if (!AsaasService.isConfigured(account)) {
          warnings.push(
            `Parcela ${inv.installmentNumber}/${inv.totalInstallments}: chave Asaas (${account}) não configurada; alteração cancelada para evitar divergência.`
          );
          continue;
        }

        try {
          // Consulta status e billingType reais no Asaas antes de alterar
          const livePayment = await AsaasService.getPayment(gwId, account);
          if (
            livePayment.status === "RECEIVED" ||
            livePayment.status === "CONFIRMED" ||
            livePayment.status === "RECEIVED_IN_CASH"
          ) {
            warnings.push(
              `Parcela ${inv.installmentNumber}/${inv.totalInstallments} (${gwId}) já consta como PAGA no Asaas e foi preservada.`
            );
            continue;
          }

          // Para cobranças já vencidas cujo vencimento não foi alterado para futuro, preserva dueDate do Asaas
          const asaasDueDate =
            targetDueDate < todayStr && livePayment.dueDate
              ? livePayment.dueDate
              : targetDueDate;

          const chargeDesc =
            effectiveDiscount > 0
              ? `Mensalidade ${inv.installmentNumber}/${newTotalInstallments} (${courseName}) - Desconto de pontualidade até o vencimento`
              : matShare > 0
              ? `Mensalidade ${inv.installmentNumber}/${newTotalInstallments} (${courseName}) + Material Didático`
              : `Mensalidade ${inv.installmentNumber}/${newTotalInstallments} - ${courseName}`;

          const updatedPayment = await AsaasService.updatePayment(
            gwId,
            {
              billingType: livePayment.billingType,
              value: newNominalTotal,
              dueDate: asaasDueDate,
              description: chargeDesc,
              discount:
                effectiveDiscount > 0
                  ? {
                      value: effectiveDiscount,
                      dueDateLimitDays: 0,
                      type: "FIXED",
                    }
                  : {
                      value: 0,
                      dueDateLimitDays: 0,
                      type: "FIXED",
                    },
              fine: { value: 2.0 },
              interest: { value: 1.0 },
            },
            account
          );

          refreshedPaymentUrl = updatedPayment.invoiceUrl || updatedPayment.bankSlipUrl || refreshedPaymentUrl;
          targetDueDate = updatedPayment.dueDate || asaasDueDate;

          // Recarrega PIX Copia e Cola / QR Code atualizados com o novo valor
          try {
            const pix = await AsaasService.getPixQrCode(gwId, account);
            if (pix?.payload) {
              refreshedPixCopia = pix.payload;
            }
            if (pix?.encodedImage) {
              refreshedPixQr = `data:image/png;base64,${pix.encodedImage}`;
            }
          } catch (pixErr) {
            console.warn(`[Asaas] Não foi possível atualizar QR Code PIX de ${gwId}:`, pixErr);
          }

          // Recarrega linha digitável do boleto atualizada com o novo valor
          try {
            const idField = await AsaasService.getIdentificationField(gwId, account);
            if (idField?.identificationField || idField?.barCode) {
              refreshedBarcode = idField.identificationField || idField.barCode;
            }
          } catch (barErr) {
            console.warn(`[Asaas] Não foi possível atualizar código de barras de ${gwId}:`, barErr);
          }

          syncedWithAsaas = true;
        } catch (asaasErr: any) {
          warnings.push(
            `Parcela ${inv.installmentNumber}/${inv.totalInstallments} (${gwId}): erro no Asaas — ${
              asaasErr?.message || "falha desconhecida"
            }. Parcela mantida sem alteração.`
          );
          continue;
        }
      }

      const billingLabel = account === "PARTNER" ? "Curso Parceiro" : "Call Cursos Isolados";
      const auditTag = `Ajustado por ${actorName} em ${new Date().toLocaleDateString("pt-BR")}${
        data.discountReason?.trim() ? ` (${data.discountReason.trim()})` : ""
      }`;

      const updatedNotes =
        effectiveDiscount > 0
          ? `Mensalidade com desconto até o vencimento: R$ ${newFinalTotal.toFixed(2)} (Valor normal após vencimento: R$ ${newNominalTotal.toFixed(2)}) [${courseName}] [Faturamento: ${billingLabel}] | ${auditTag}`
          : matShare > 0
          ? `Mensalidade R$ ${newTuitionAfterDiscount.toFixed(2)} + Taxa de Material R$ ${matShare.toFixed(2)} [${courseName}] [Faturamento: ${billingLabel}] | ${auditTag}`
          : `Mensalidade regular - ${courseName} [Faturamento: ${billingLabel}] | ${auditTag}`;

      await db
        .update(invoices)
        .set({
          totalInstallments: newTotalInstallments,
          amount: newNominalTotal.toFixed(2),
          discountAmount: effectiveDiscount.toFixed(2),
          finalAmount: newFinalTotal.toFixed(2),
          tuitionAmount: newTuitionAfterDiscount.toFixed(2),
          materialAmount: matShare.toFixed(2),
          dueDate: targetDueDate,
          gatewayPaymentUrl: refreshedPaymentUrl,
          pixCopiaECola: refreshedPixCopia,
          pixQrCodeUrl: refreshedPixQr,
          barcode: refreshedBarcode,
          notes: updatedNotes,
          lastSyncedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(invoices.id, inv.id));

      updatedInvoicesCount++;
      if (syncedWithAsaas) {
        asaasSyncedCount++;
      }
    }

    // 3. REDUÇÃO DE PARCELAMENTO: cancela parcelas excedentes no Asaas e remove do banco
    for (const inv of invoicesToRemove) {
      const account = resolveAsaasAccount(inv.gateway);
      const gwId = inv.gatewayInvoiceId?.trim() || "";
      let canDeleteLocal = true;

      if (gwId.startsWith("pay_") && !/_\d+$/.test(gwId)) {
        if (AsaasService.isConfigured(account)) {
          try {
            const livePayment = await AsaasService.getPayment(gwId, account);
            if (
              livePayment.status === "RECEIVED" ||
              livePayment.status === "CONFIRMED" ||
              livePayment.status === "RECEIVED_IN_CASH"
            ) {
              warnings.push(
                `Parcela ${inv.installmentNumber}/${inv.totalInstallments} (${gwId}) já foi PAGA no Asaas e não pôde ser removida.`
              );
              canDeleteLocal = false;
            } else {
              await AsaasService.deletePayment(gwId, account);
              asaasSyncedCount++;
            }
          } catch (delErr: any) {
            warnings.push(
              `Parcela ${inv.installmentNumber}/${inv.totalInstallments} (${gwId}): erro ao cancelar no Asaas (${
                delErr?.message || "falha"
              }). Mantida sem remoção.`
            );
            canDeleteLocal = false;
          }
        }
      }

      if (canDeleteLocal) {
        await db.delete(payments).where(eq(payments.invoiceId, inv.id));
        await db.delete(invoices).where(eq(invoices.id, inv.id));
        cancelledInvoicesCount++;
      }
    }

    // 4. AUMENTO DE PARCELAMENTO: gera novas mensalidades sequenciais (e cria cobranças no Asaas)
    if (extraToCreateCount > 0) {
      const maxExistingNumber = allTuitionInvoices.reduce(
        (max, inv) => Math.max(max, inv.installmentNumber || 0),
        0
      );
      const lastDueDateStr =
        invoicesToKeep[invoicesToKeep.length - 1]?.dueDate ||
        allTuitionInvoices[allTuitionInvoices.length - 1]?.dueDate ||
        todayStr;
      const [baseYear, baseMonth] = String(lastDueDateStr).split("-").map(Number);

      const guardian = enrollment.student?.guardian;
      const customerInfo = {
        name: guardian?.fullName || enrollment.student?.fullName || "Responsável",
        cpf: guardian?.cpf || enrollment.student?.cpf || "00000000000",
        email: guardian?.email || enrollment.student?.email || undefined,
        phone: guardian?.phone || enrollment.student?.phone || undefined,
        address: guardian?.address || enrollment.student?.address || undefined,
      };

      const newTuitionAfterDiscount = Number((monthlyTuition - effectiveDiscount).toFixed(2));
      const billingLabel = primaryAccount === "PARTNER" ? "Curso Parceiro" : "Call Cursos Isolados";
      const auditTag = `Parcelamento ajustado por ${actorName} em ${new Date().toLocaleDateString("pt-BR")}${
        data.discountReason?.trim() ? ` (${data.discountReason.trim()})` : ""
      }`;

      for (let idx = 0; idx < extraToCreateCount; idx++) {
        const nextInstNumber = maxExistingNumber + idx + 1;
        const nextDateObj = new Date(
          baseYear || new Date().getFullYear(),
          (baseMonth || new Date().getMonth() + 1) - 1 + (idx + 1),
          1
        );
        let dueDateString = `${nextDateObj.getFullYear()}-${String(
          nextDateObj.getMonth() + 1
        ).padStart(2, "0")}-${String(safeDueDay).padStart(2, "0")}`;

        if (dueDateString < todayStr) {
          const safeDate = new Date();
          safeDate.setDate(safeDate.getDate() + 3 + idx * 30);
          dueDateString = safeDate.toISOString().split("T")[0];
        }

        const newInvoiceId = crypto.randomUUID();
        const chargeDesc =
          effectiveDiscount > 0
            ? `Mensalidade ${nextInstNumber}/${newTotalInstallments} (${courseName}) - Desconto de pontualidade até o vencimento`
            : `Mensalidade ${nextInstNumber}/${newTotalInstallments} - ${courseName}`;

        let gatewayName: string = isExternalOnlyContract
          ? "INTERNAL"
          : primaryAccount === "PARTNER"
          ? "ASAAS_PARTNER"
          : "ASAAS_CALL";
        let gatewayInvoiceId: string | null = null;
        let gatewayPaymentUrl: string | null = null;
        let pixCopiaECola: string | null = null;
        let pixQrCodeUrl: string | null = null;
        let barcode: string | null = null;

        if (isSubscriptionContract && baseSubscriptionId) {
          gatewayInvoiceId = `${baseSubscriptionId}_${nextInstNumber}`;
          asaasSyncedCount++;
        } else if (!isExternalOnlyContract) {
          try {
            const charge = await BillingGatewayService.createCharge(
              {
                id: newInvoiceId,
                description: chargeDesc,
                amount: monthlyTuition,
                discountAmount: effectiveDiscount,
                finalAmount: newTuitionAfterDiscount,
                dueDate: dueDateString,
                invoiceType: "TUITION",
              },
              customerInfo,
              primaryAccount
            );
            gatewayName = charge.gateway;
            gatewayInvoiceId = charge.gatewayInvoiceId;
            gatewayPaymentUrl = charge.gatewayPaymentUrl;
            pixCopiaECola = charge.pixCopiaECola;
            pixQrCodeUrl = charge.pixQrCodeUrl;
            barcode = charge.barcode;
            asaasSyncedCount++;
          } catch (createErr: any) {
            warnings.push(
              `Nova parcela ${nextInstNumber}/${newTotalInstallments}: falha ao criar cobrança no Asaas (${
                createErr?.message || "erro"
              }). Parcela não criada.`
            );
            continue;
          }
        }

        const newNotes =
          effectiveDiscount > 0
            ? `Mensalidade com desconto até o vencimento: R$ ${newTuitionAfterDiscount.toFixed(2)} (Valor normal após vencimento: R$ ${monthlyTuition.toFixed(2)}) [${courseName}] [Faturamento: ${billingLabel}] | ${auditTag}`
            : `Mensalidade regular - ${courseName} [Faturamento: ${billingLabel}] | ${auditTag}`;

        await db.insert(invoices).values({
          id: newInvoiceId,
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          invoiceType: "TUITION",
          installmentNumber: nextInstNumber,
          totalInstallments: newTotalInstallments,
          amount: monthlyTuition.toFixed(2),
          discountAmount: effectiveDiscount.toFixed(2),
          finalAmount: newTuitionAfterDiscount.toFixed(2),
          tuitionAmount: newTuitionAfterDiscount.toFixed(2),
          materialAmount: "0.00",
          isUnified: false,
          unifiedDetails: null,
          dueDate: dueDateString,
          status: "PENDING",
          gateway: gatewayName,
          gatewayInvoiceId,
          gatewayPaymentUrl,
          pixCopiaECola,
          pixQrCodeUrl,
          barcode,
          notes: newNotes,
          lastSyncedAt: new Date(),
        });

        createdInvoicesCount++;
      }
    }

    // 5. Atualiza totalInstallments nas parcelas já pagas para manter a numeração (ex.: 1/8, 2/8) coerente
    if (data.changeInstallmentsCount && paidTuitionInvoices.length > 0) {
      await db
        .update(invoices)
        .set({ totalInstallments: newTotalInstallments, updatedAt: new Date() })
        .where(
          inArray(
            invoices.id,
            paidTuitionInvoices.map((i) => i.id)
          )
        );
    }

    revalidatePath("/academic/students");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/defaulters");
    revalidatePath("/financial/cashflow");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/dashboard");
    revalidatePath(`/academic/enrollments/${enrollment.id}/carne`);
    revalidatePath(`/academic/enrollments/${enrollment.id}/receipt`);

    const totalTouched = updatedInvoicesCount + createdInvoicesCount + cancelledInvoicesCount;
    if (totalTouched === 0 && warnings.length > 0) {
      return {
        success: false,
        updatedInvoicesCount: 0,
        createdInvoicesCount: 0,
        cancelledInvoicesCount: 0,
        asaasSyncedCount: 0,
        warnings,
        error: warnings[0],
      };
    }

    const summaryParts: string[] = [];
    if (updatedInvoicesCount > 0) summaryParts.push(`${updatedInvoicesCount} atualizada(s)`);
    if (createdInvoicesCount > 0) summaryParts.push(`${createdInvoicesCount} criada(s)`);
    if (cancelledInvoicesCount > 0) summaryParts.push(`${cancelledInvoicesCount} cancelada(s)`);

    return {
      success: true,
      updatedInvoicesCount,
      createdInvoicesCount,
      cancelledInvoicesCount,
      asaasSyncedCount,
      warnings,
      message:
        asaasSyncedCount > 0
          ? `Parcelamento salvo (${summaryParts.join(", ")}) e ${asaasSyncedCount} operação(ões) sincronizada(s) com o Asaas (PIX e boletos atualizados)!`
          : `Contrato atualizado (${summaryParts.join(", ")}) com sucesso!`,
    };
  } catch (error: any) {
    console.error("[updateContractFinancialsAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao atualizar valores financeiros do contrato.",
    };
  }
}
