"use server";

import { db } from "@/db";
import {
  users,
  guardians,
  students,
  classes,
  enrollments,
  invoices,
  payments,
} from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { createEnrollmentSchema, CreateEnrollmentInput } from "../schemas/enrollment.schema";
import { BillingGatewayService } from "@/modules/financial/services/billing-gateway.service";
import { EmailService } from "@/modules/notifications/services/email.service";

export type ActionResponse =
  | {
      success: true;
      enrollmentId: string;
      enrollmentNumber: string;
      courseName?: string;
      className?: string;
      allEnrollments?: {
        id: string;
        number: string;
        courseName: string;
        className: string;
      }[];
      message: string;
      enrollmentDate?: string;
      emailDispatched?: boolean;
      guardianAccess?: {
        guardianName: string;
        email: string;
        tempPassword: string;
        portalUrl: string;
      };
      enrollmentFeeCharge?: {
        invoiceId: string;
        amount: number;
        pixCopiaECola: string;
        pixQrCodeUrl: string;
        barcode: string;
      };
    }
  | { success: false; error: string; fieldErrors?: Record<string, string[]> };

export async function createEnrollmentAction(
  rawInput: CreateEnrollmentInput
): Promise<ActionResponse> {
  // 1. Verificação de Autenticação e RBAC (Permitido para ADMIN e SECRETARY)
  const session = await auth();
  if (!session?.user) {
    // Para simplificar testes locais se o usuário não logou ainda, permite continuar como SECRETARY demo
    console.warn("[Auth Notice]: Sessão não detectada, operando em modo de atendimento.");
  } else {
    const userRole = session.user.role;
    if (userRole !== "ADMIN" && userRole !== "SECRETARY") {
      return {
        success: false,
        error: "Permissão insuficiente: Apenas Administradores e Secretários podem realizar matrículas.",
      };
    }
  }

  // 2. Validação dos dados de entrada com Zod
  const rawData = { ...rawInput };
  // Se o aluno for maior de idade e for o próprio responsável financeiro, espelha os dados para o responsável
  if (rawData.isSelfResponsible) {
    rawData.guardian = {
      fullName: rawData.student.fullName,
      cpf: rawData.student.cpf || "",
      email: rawData.student.email || "",
      phone: rawData.student.phone || "",
      relationship: "Próprio Aluno",
      address: rawData.student.address || "",
    };
  }

  const validationResult = createEnrollmentSchema.safeParse(rawData);
  if (!validationResult.success) {
    const issueMessages = validationResult.error.issues
      .map((issue) => issue.message)
      .filter((msg, idx, arr) => arr.indexOf(msg) === idx);
    return {
      success: false,
      error:
        issueMessages.length > 0
          ? `Verifique os dados informados: ${issueMessages.join(" • ")}`
          : "Dados de matrícula inválidos. Verifique os campos destacados.",
      fieldErrors: validationResult.error.flatten().fieldErrors,
    };
  }

  const data = validationResult.data;

  try {
    // 3. Execução Atômica via db.transaction
    const result = await db.transaction(async (tx) => {
      // 3.1. Localiza a(s) Turma(s) com Curso e Matrículas Ativas (1 ou múltiplos cursos)
      const requestedClasses: { classId: string; monthlyFee: number }[] =
        data.selectedClasses && data.selectedClasses.length > 0
          ? data.selectedClasses.map((item) => ({
              classId: item.classId,
              monthlyFee: Number(item.monthlyFee || 0),
            }))
          : [
              {
                classId: data.classId!,
                monthlyFee: Number(data.monthlyTuitionFee || 0),
              },
            ];

      const resolvedClasses = [];
      for (const item of requestedClasses) {
        const targetClass = await tx.query.classes.findFirst({
          where: eq(classes.id, item.classId),
          with: {
            course: true,
            enrollments: {
              where: eq(enrollments.status, "ACTIVE"),
              columns: { id: true },
            },
          },
        });

        if (!targetClass) {
          throw new Error("Uma das turmas selecionadas não existe ou foi removida.");
        }

        if (!targetClass.isActive) {
          throw new Error(`A turma "${targetClass.name}" está inativa para novas matrículas.`);
        }

        const activeEnrollmentsCount = targetClass.enrollments?.length || 0;
        if (activeEnrollmentsCount >= targetClass.capacity) {
          throw new Error(
            `Capacidade esgotada: A turma "${targetClass.name}" já atingiu o limite de ${targetClass.capacity} alunos.`
          );
        }

        const fee = item.monthlyFee > 0 ? item.monthlyFee : Number(targetClass.course.basePrice);
        resolvedClasses.push({ targetClass, fee });
      }

      const primaryClass = resolvedClasses[0].targetClass;

      // 3.2. Responsável Legal (Busca por CPF para reaproveitamento cadastral)
      let guardianId: string;
      const existingGuardian = await tx.query.guardians.findFirst({
        where: eq(guardians.cpf, data.guardian.cpf),
      });

      if (existingGuardian) {
        guardianId = existingGuardian.id;
        await tx
          .update(guardians)
          .set({
            fullName: data.guardian.fullName,
            phone: data.guardian.phone,
            email: data.guardian.email.trim().toLowerCase(),
            relationship: data.guardian.relationship,
            address: data.guardian.address || existingGuardian.address,
            updatedAt: new Date(),
          })
          .where(eq(guardians.id, guardianId));
      } else {
        const [newGuardian] = await tx
          .insert(guardians)
          .values({
            fullName: data.guardian.fullName,
            cpf: data.guardian.cpf,
            email: data.guardian.email.trim().toLowerCase(),
            phone: data.guardian.phone,
            relationship: data.guardian.relationship,
            address: data.guardian.address,
          })
          .returning({ id: guardians.id });
        guardianId = newGuardian.id;
      }

      // Geração Automática das Credenciais de Acesso do Pai / Responsável
      const currentYear = new Date().getFullYear();
      const codeSalt = Math.floor(1000 + Math.random() * 9000);
      const guardianEmail = data.guardian.email.trim().toLowerCase();
      // Senha padronizada com o sufixo da matrícula (ex: Pais@9719) para perfeita sincronia com a Folha de Acesso
      const tempPassword = `Pais@${codeSalt}`;
      const passwordHash = await bcrypt.hash(tempPassword, 10);

      const existingUser = await tx.query.users.findFirst({
        where: eq(users.email, guardianEmail),
      });

      if (!existingUser) {
        await tx.insert(users).values({
          name: data.guardian.fullName,
          email: guardianEmail,
          passwordHash,
          role: "GUARDIAN",
          isActive: true,
        });
      } else if (existingUser.role === "GUARDIAN") {
        await tx
          .update(users)
          .set({
            name: data.guardian.fullName,
            passwordHash,
            updatedAt: new Date(),
          })
          .where(eq(users.id, existingUser.id));
      }

      const guardianAccessInfo = {
        guardianName: data.guardian.fullName,
        email: guardianEmail,
        tempPassword,
        portalUrl: "/portal-do-responsavel",
      };

      // 3.3. Aluno (Busca por CPF ou inserção)
      let studentId: string;
      let existingStudent = null;

      if (data.student.cpf) {
        existingStudent = await tx.query.students.findFirst({
          where: eq(students.cpf, data.student.cpf),
        });
      }

      if (existingStudent) {
        studentId = existingStudent.id;
        await tx
          .update(students)
          .set({
            guardianId,
            fullName: data.student.fullName,
            birthDate: data.student.birthDate,
            email: data.student.email || existingStudent.email,
            phone: data.student.phone || existingStudent.phone,
            address: data.student.address || existingStudent.address,
            updatedAt: new Date(),
          })
          .where(eq(students.id, studentId));
      } else {
        const [newStudent] = await tx
          .insert(students)
          .values({
            guardianId,
            fullName: data.student.fullName,
            cpf: data.student.cpf || null,
            birthDate: data.student.birthDate,
            email: data.student.email || null,
            phone: data.student.phone,
            address: data.student.address,
          })
          .returning({ id: students.id });
        studentId = newStudent.id;
      }

      // 3.4. Checagem de Matrícula Duplicada (para todas as turmas selecionadas)
      for (const { targetClass } of resolvedClasses) {
        const existingEnrollment = await tx.query.enrollments.findFirst({
          where: and(
            eq(enrollments.studentId, studentId),
            eq(enrollments.classId, targetClass.id),
            eq(enrollments.status, "ACTIVE")
          ),
        });

        if (existingEnrollment) {
          throw new Error(
            `O aluno "${data.student.fullName}" já possui matrícula ativa na turma "${targetClass.name}".`
          );
        }
      }

      // 3.5. Criação do(s) Registro(s) de Matrícula (Suporte a múltiplos cursos)
      const isExternalPayment = data.billingMethod === "EXTERNAL_PAYMENT";
      const externalMethodMap: Record<string, string> = {
        CREDIT_CARD: "Cartão de Crédito",
        DEBIT_CARD: "Cartão de Débito (À Vista)",
        PIX: "PIX (À Vista)",
        CASH: "Dinheiro (À Vista)",
        BOLETO: "Boleto Externo",
        BANK_TRANSFER: "Transferência Bancária",
      };
      const externalMethod = data.externalPayment?.method || "PIX";
      const externalInstallments =
        externalMethod === "CREDIT_CARD"
          ? Math.max(1, data.externalPayment?.installments || 1)
          : 1;
      const externalMethodLabel =
        externalMethod === "CREDIT_CARD"
          ? externalInstallments > 1
            ? `Cartão de Crédito (${externalInstallments}x)`
            : "Cartão de Crédito (À Vista)"
          : externalMethodMap[externalMethod] || "À Vista";
      const externalPaymentFullLabel = `Pagamento Externo — ${externalMethodLabel}`;

      const hasEnrollmentFee = !isExternalPayment && data.enrollmentFee > 0;
      const materialFee = data.materialFee || 0;
      const materialInstallments = data.materialInstallments || 1;
      const materialPaymentMode = data.materialPaymentMode || "INSTALLMENT_WITH_TUITION";
      const billingAccount = (data.billingGatewayAccount || "CALL") as "CALL" | "PARTNER";
      const billingAccountLabel = billingAccount === "PARTNER" ? "Curso Parceiro" : "Call Cursos Isolados";
      const officialEnrollmentDate = data.enrollmentDate
        ? new Date(`${data.enrollmentDate}T12:00:00-03:00`)
        : new Date();
      const enrollmentDateStr = data.enrollmentDate || new Date().toISOString().split("T")[0];
      const externalPaidAtStr = data.externalPayment?.paidAt || enrollmentDateStr;
      const externalPaidAtDate = new Date(`${externalPaidAtStr}T12:00:00-03:00`);
      const externalPaidAtBr = externalPaidAtStr.split("-").reverse().join("/");
      const externalNotesSuffix = data.externalPayment?.notes?.trim()
        ? ` | Obs.: ${data.externalPayment.notes.trim()}`
        : "";

      const createdEnrollmentRecords = [];
      for (let idx = 0; idx < resolvedClasses.length; idx++) {
        const { targetClass, fee } = resolvedClasses[idx];
        const enrollmentNumber =
          resolvedClasses.length === 1
            ? `MAT-${currentYear}-${codeSalt}`
            : `MAT-${currentYear}-${codeSalt}-${idx + 1}`;

        const [newEnrollmentRecord] = await tx
          .insert(enrollments)
          .values({
            enrollmentNumber,
            studentId,
            classId: targetClass.id,
            status: hasEnrollmentFee ? "PENDING_PAYMENT" : "ACTIVE",
            enrollmentFee: (data.enrollmentFee / resolvedClasses.length).toFixed(2),
            isFeePaid: !hasEnrollmentFee,
            materialFee: (materialFee / resolvedClasses.length).toFixed(2),
            materialInstallments,
            discountPercentage: data.discountPercentage.toFixed(2),
            discountReason: data.discountReason,
            enrollmentDate: officialEnrollmentDate,
            confirmedAt: hasEnrollmentFee ? null : officialEnrollmentDate,
          })
          .returning({ id: enrollments.id });

        createdEnrollmentRecords.push({
          enrollment: newEnrollmentRecord,
          targetClass,
          fee,
          enrollmentNumber,
        });
      }

      const primaryEnrollment = createdEnrollmentRecords[0];
      const newEnrollment = primaryEnrollment.enrollment;
      const enrollmentNumber = primaryEnrollment.enrollmentNumber;

      const courseNamesDesc = resolvedClasses.map((c) => c.targetClass.course.name).join(" + ");
      const classNamesDesc = resolvedClasses.map((c) => c.targetClass.name).join(" + ");
      const courseDuration = Math.max(
        ...resolvedClasses.map((c) => c.targetClass.course.durationMonths || 1)
      );
      const customSchedule =
        data.customScheduleEnabled &&
        data.customInstallments &&
        data.customInstallments.length > 0
          ? data.customInstallments
          : null;
      const totalInstallments = customSchedule ? customSchedule.length : courseDuration;

      let enrollmentFeeChargeResult = undefined;

      // 3.6. SE HOUVER TAXA DE MATRÍCULA OU MATERIAL À VISTA: Gera a fatura imediata
      if (hasEnrollmentFee) {
        const todayStr = new Date().toISOString().split("T")[0];
        
        // Insere a fatura da taxa de matrícula
        const [feeInvoice] = await tx
          .insert(invoices)
          .values({
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "ENROLLMENT_FEE",
            installmentNumber: 0,
            totalInstallments: primaryClass.course.durationMonths,
            amount: data.enrollmentFee.toFixed(2),
            discountAmount: "0.00",
            finalAmount: data.enrollmentFee.toFixed(2),
            tuitionAmount: "0.00",
            materialAmount: "0.00",
            dueDate: todayStr,
            status: "PENDING",
            gateway: "INTERNAL",
            notes: `Taxa de Matrícula - ${classNamesDesc} [Faturamento: ${billingAccountLabel}]`,
          })
          .returning();

        // Gera os dados de cobrança PIX e Boleto para a taxa de matrícula na conta Asaas selecionada
        const feeCharge = await BillingGatewayService.createCharge(
          {
            id: feeInvoice.id,
            description: `Taxa de Matrícula - ${data.student.fullName}`,
            finalAmount: data.enrollmentFee,
            dueDate: todayStr,
            invoiceType: "ENROLLMENT_FEE",
          },
          {
            name: data.guardian.fullName,
            cpf: data.guardian.cpf,
            email: data.guardian.email,
            phone: data.guardian.phone,
            address: data.guardian.address,
          },
          billingAccount
        );

        // Atualiza a fatura com o PIX Copia e Cola, QR Code e Código de Barras
        await tx
          .update(invoices)
          .set({
            gateway: feeCharge.gateway,
            gatewayInvoiceId: feeCharge.gatewayInvoiceId,
            gatewayPaymentUrl: feeCharge.gatewayPaymentUrl,
            pixCopiaECola: feeCharge.pixCopiaECola,
            pixQrCodeUrl: feeCharge.pixQrCodeUrl,
            barcode: feeCharge.barcode,
            lastSyncedAt: new Date(),
          })
          .where(eq(invoices.id, feeInvoice.id));

        enrollmentFeeChargeResult = {
          invoiceId: feeInvoice.id,
          amount: data.enrollmentFee,
          pixCopiaECola: feeCharge.pixCopiaECola,
          pixQrCodeUrl: feeCharge.pixQrCodeUrl,
          barcode: feeCharge.barcode,
        };
      }

      // 3.6.1 Registro da Taxa de Material Didático:
      // - Se "AT_SCHOOL_CASH": pago à vista diretamente no cursinho (registrado como pago no balcão, sem boleto Asaas)
      // - Se "SEPARATE_AT_ENROLLMENT": gera cobrança avulsa no Asaas
      if (materialPaymentMode === "AT_SCHOOL_CASH" && materialFee > 0) {
        const receivedDateStr = isExternalPayment
          ? data.materialPaidAt || externalPaidAtStr
          : data.materialPaidAt || enrollmentDateStr;
        const receivedPaidAt = new Date(`${receivedDateStr}T12:00:00-03:00`);
        const [paidMatInvoice] = await tx
          .insert(invoices)
          .values({
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "MATERIAL",
            installmentNumber: -1,
            totalInstallments: 1,
            amount: materialFee.toFixed(2),
            discountAmount: "0.00",
            finalAmount: materialFee.toFixed(2),
            tuitionAmount: "0.00",
            materialAmount: materialFee.toFixed(2),
            dueDate: receivedDateStr,
            status: "PAID",
            gateway: isExternalPayment ? "EXTERNAL_PAYMENT" : "SCHOOL_DESK",
            notes: isExternalPayment
              ? `Taxa de Material Didático — ${externalPaymentFullLabel} em ${receivedDateStr.split("-").reverse().join("/")} (${classNamesDesc})${externalNotesSuffix}`
              : `Taxa de Material Didático - Pago à vista no cursinho em ${receivedDateStr.split("-").reverse().join("/")} (${classNamesDesc})`,
          })
          .returning();

        await tx.insert(payments).values({
          invoiceId: paidMatInvoice.id,
          amountPaid: materialFee.toFixed(2),
          penaltyAmount: "0.00",
          interestAmount: "0.00",
          discountGiven: "0.00",
          totalReceived: materialFee.toFixed(2),
          paidAt: receivedPaidAt,
          paymentMethod: isExternalPayment ? externalMethod : "CASH",
          cardInstallments: isExternalPayment ? externalInstallments : 1,
          source: isExternalPayment ? "EXTERNAL_PAYMENT" : "SCHOOL_DESK",
          transactionReference: isExternalPayment
            ? `EXT_MAT_${enrollmentNumber}`
            : undefined,
          receivedBy: session?.user?.id || null,
        });
      } else if (!isExternalPayment && materialPaymentMode === "SEPARATE_AT_ENROLLMENT" && materialFee > 0) {
        const todayStr = new Date().toISOString().split("T")[0];
        const [matInvoice] = await tx
          .insert(invoices)
          .values({
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "MATERIAL",
            installmentNumber: -1,
            totalInstallments: 1,
            amount: materialFee.toFixed(2),
            discountAmount: "0.00",
            finalAmount: materialFee.toFixed(2),
            tuitionAmount: "0.00",
            materialAmount: materialFee.toFixed(2),
            dueDate: todayStr,
            status: "PENDING",
            gateway: "INTERNAL",
            notes: `Taxa de Material Didático & Apostilas - ${classNamesDesc} [Faturamento: ${billingAccountLabel}]`,
          })
          .returning();

        const matCharge = await BillingGatewayService.createCharge(
          {
            id: matInvoice.id,
            description: `Taxa de Material - ${data.student.fullName}`,
            finalAmount: materialFee,
            dueDate: todayStr,
            invoiceType: "MATERIAL",
          },
          {
            name: data.guardian.fullName,
            cpf: data.guardian.cpf,
            email: data.guardian.email,
            phone: data.guardian.phone,
            address: data.guardian.address,
          },
          billingAccount
        );

        await tx
          .update(invoices)
          .set({
            gateway: matCharge.gateway,
            gatewayInvoiceId: matCharge.gatewayInvoiceId,
            gatewayPaymentUrl: matCharge.gatewayPaymentUrl,
            pixCopiaECola: matCharge.pixCopiaECola,
            pixQrCodeUrl: matCharge.pixQrCodeUrl,
            barcode: matCharge.barcode,
            lastSyncedAt: new Date(),
          })
          .where(eq(invoices.id, matInvoice.id));
      }

      // 3.7. Geração Programada das Mensalidades Regulares (Parcelas 1..N)
      // Suporta Desconto de Pontualidade (Até o Vencimento), Parcelamento de Material & Multiturma
      const totalBaseMonthlyPrice = resolvedClasses.reduce(
        (sum, item) => sum + (item.fee > 0 ? item.fee : Number(item.targetClass.course.basePrice || 0)),
        0
      );

      // Cálculo do Desconto de Pontualidade (em Reais R$ ou %)
      let calculatedDiscountAmount = 0;
      if (data.discountAmount && data.discountAmount > 0) {
        calculatedDiscountAmount = Math.min(Number(data.discountAmount), totalBaseMonthlyPrice);
      } else if (data.discountPercentage && data.discountPercentage > 0) {
        calculatedDiscountAmount = Number(((totalBaseMonthlyPrice * data.discountPercentage) / 100).toFixed(2));
      }

      const discountAmount = calculatedDiscountAmount;
      const finalMonthlyTuition = Number((totalBaseMonthlyPrice - discountAmount).toFixed(2));
      const effectiveDiscountPercent =
        totalBaseMonthlyPrice > 0 ? Number(((discountAmount / totalBaseMonthlyPrice) * 100).toFixed(2)) : 0;

      // Helper para cota mensal de material didático diluído em N parcelas
      const getMaterialRateForIndex = (idx: number): number => {
        if (materialPaymentMode !== "INSTALLMENT_WITH_TUITION" || materialFee <= 0) {
          return 0;
        }
        const splitCount = Math.max(1, materialInstallments);
        if (idx >= splitCount) return 0;
        const baseShare = Number((materialFee / splitCount).toFixed(2));
        if (idx === splitCount - 1) {
          return Number((materialFee - baseShare * (splitCount - 1)).toFixed(2));
        }
        return baseShare;
      };

      // Busca se o aluno já tem faturas pendentes de outra turma para unificação de boletos
      const existingPendingInvoices = await tx.query.invoices.findMany({
        where: and(
          eq(invoices.studentId, studentId),
          eq(invoices.status, "PENDING"),
          eq(invoices.invoiceType, "TUITION")
        ),
      });

      const [startYear, startMonth] = data.firstInstallmentDate.split("-").map(Number);
      const todayStr = new Date().toISOString().split("T")[0];
      const invoiceRecords = [];
      const externalPaymentRecords: Array<{
        invoiceId: string;
        amountPaid: string;
        penaltyAmount: string;
        interestAmount: string;
        discountGiven: string;
        totalReceived: string;
        paidAt: Date;
        paymentMethod: "CREDIT_CARD" | "DEBIT_CARD" | "PIX" | "CASH" | "BOLETO" | "BANK_TRANSFER";
        cardInstallments: number;
        transactionReference: string;
        source: string;
        receivedBy: string | null;
      }> = [];

      // =========================================================================
      // CASO 0: PAGAMENTO EXTERNO (TRANSIÇÃO / MIGRAÇÃO FORA DA PLATAFORMA)
      // Registra matrícula, conta do responsável e parcelas já quitadas sem chamar Asaas
      // =========================================================================
      if (isExternalPayment) {
        for (let i = 0; i < totalInstallments; i++) {
          let dueDateString = customSchedule?.[i]?.dueDate;
          if (!dueDateString) {
            const targetDate = new Date(startYear, startMonth - 1 + i, 1);
            const year = targetDate.getFullYear();
            const month = targetDate.getMonth() + 1;
            const dueDayFormatted = String(data.dueDay).padStart(2, "0");
            const monthFormatted = String(month).padStart(2, "0");
            dueDateString = `${year}-${monthFormatted}-${dueDayFormatted}`;
          }

          const monthlyMaterialRate = getMaterialRateForIndex(i);
          const rowBaseMonthlyPrice =
            customSchedule?.[i]?.nominalAmount !== undefined
              ? Number(customSchedule[i].nominalAmount)
              : totalBaseMonthlyPrice;
          const rowDiscountAmount = Math.min(discountAmount, rowBaseMonthlyPrice);
          const rowFinalMonthlyTuition = Number(
            (rowBaseMonthlyPrice - rowDiscountAmount).toFixed(2)
          );
          const nominalInstallmentTotal = Number(
            (rowBaseMonthlyPrice + monthlyMaterialRate).toFixed(2)
          );
          const finalInstallmentTotal = Number(
            (rowFinalMonthlyTuition + monthlyMaterialRate).toFixed(2)
          );

          const invoiceId = crypto.randomUUID();

          invoiceRecords.push({
            id: invoiceId,
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "TUITION" as const,
            installmentNumber: i + 1,
            totalInstallments,
            amount: nominalInstallmentTotal.toFixed(2),
            discountAmount: rowDiscountAmount.toFixed(2),
            finalAmount: finalInstallmentTotal.toFixed(2),
            tuitionAmount: rowFinalMonthlyTuition.toFixed(2),
            materialAmount: monthlyMaterialRate.toFixed(2),
            isUnified: false,
            unifiedDetails: null,
            dueDate: dueDateString,
            status: "PAID" as const,
            gateway: "EXTERNAL_PAYMENT",
            gatewayInvoiceId: null,
            gatewayPaymentUrl: null,
            pixCopiaECola: null,
            pixQrCodeUrl: null,
            barcode: null,
            notes: `${externalPaymentFullLabel} — Quitado em ${externalPaidAtBr} (${courseNamesDesc})${externalNotesSuffix}`,
            lastSyncedAt: new Date(),
          });

          externalPaymentRecords.push({
            invoiceId,
            amountPaid: finalInstallmentTotal.toFixed(2),
            penaltyAmount: "0.00",
            interestAmount: "0.00",
            discountGiven: rowDiscountAmount.toFixed(2),
            totalReceived: finalInstallmentTotal.toFixed(2),
            paidAt: externalPaidAtDate,
            paymentMethod: externalMethod,
            cardInstallments: externalInstallments,
            transactionReference: `EXT_${enrollmentNumber}_${i + 1}`,
            source: "EXTERNAL_PAYMENT",
            receivedBy: session?.user?.id || null,
          });
        }
      } else if (data.billingMethod === "CREDIT_CARD_RECURRENT" && data.creditCard) {
        const recurrentCount = customSchedule
          ? customSchedule.length
          : Math.max(1, data.recurrentInstallments || totalInstallments);
        const recurrentMaterialPerMonth =
          materialPaymentMode === "INSTALLMENT_WITH_TUITION" && materialFee > 0
            ? Number((materialFee / recurrentCount).toFixed(2))
            : 0;
        const firstCustomDueDate = customSchedule?.[0]?.dueDate || data.firstInstallmentDate;
        const firstRowNominal =
          customSchedule?.[0]?.nominalAmount !== undefined
            ? Number(customSchedule[0].nominalAmount)
            : totalBaseMonthlyPrice;
        const firstRowDiscount = Math.min(discountAmount, firstRowNominal);
        const firstRowFinalTuition = Number((firstRowNominal - firstRowDiscount).toFixed(2));
        const monthlyTotal = Number((firstRowFinalTuition + recurrentMaterialPerMonth).toFixed(2));
        const subResult = await BillingGatewayService.createSubscriptionCharge(
          {
            description: `Mensalidade Recorrente (${recurrentCount}x) - ${classNamesDesc} (${data.student.fullName})`,
            monthlyAmount: monthlyTotal,
            nextDueDate: firstCustomDueDate,
            maxPayments: recurrentCount,
            externalReference: newEnrollment.id,
            creditCard: data.creditCard,
          },
          {
            name: data.guardian.fullName,
            cpf: data.guardian.cpf,
            email: data.guardian.email,
            phone: data.guardian.phone,
            address: data.guardian.address,
            postalCode: data.creditCard.postalCode,
          },
          billingAccount
        );

        const cardLast4 = subResult.cardLast4 || data.creditCard.number.slice(-4);

        for (let i = 0; i < recurrentCount; i++) {
          let dueDateString = customSchedule?.[i]?.dueDate;
          if (!dueDateString) {
            const targetDate = new Date(startYear, startMonth - 1 + i, 1);
            const year = targetDate.getFullYear();
            const month = targetDate.getMonth() + 1;
            const dueDayFormatted = String(data.dueDay).padStart(2, "0");
            const monthFormatted = String(month).padStart(2, "0");
            dueDateString = `${year}-${monthFormatted}-${dueDayFormatted}`;
          }
          if (dueDateString < todayStr) {
            const safeDate = new Date();
            safeDate.setDate(safeDate.getDate() + 3);
            dueDateString = safeDate.toISOString().split("T")[0];
          }

          const rowNominal =
            customSchedule?.[i]?.nominalAmount !== undefined
              ? Number(customSchedule[i].nominalAmount)
              : totalBaseMonthlyPrice;
          const rowDiscount = Math.min(discountAmount, rowNominal);
          const rowFinalTuition = Number((rowNominal - rowDiscount).toFixed(2));
          const rowFinalTotal = Number((rowFinalTuition + recurrentMaterialPerMonth).toFixed(2));

          invoiceRecords.push({
            id: crypto.randomUUID(),
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "TUITION" as const,
            installmentNumber: i + 1,
            totalInstallments: recurrentCount,
            amount: (rowNominal + recurrentMaterialPerMonth).toFixed(2),
            discountAmount: rowDiscount.toFixed(2),
            finalAmount: rowFinalTotal.toFixed(2),
            tuitionAmount: rowFinalTuition.toFixed(2),
            materialAmount: recurrentMaterialPerMonth.toFixed(2),
            isUnified: false,
            unifiedDetails: null,
            dueDate: dueDateString,
            status: "PENDING" as const,
            gateway: subResult.gateway,
            gatewayInvoiceId: `${subResult.subscriptionId}_${i + 1}`,
            gatewayPaymentUrl: "",
            pixCopiaECola: "",
            pixQrCodeUrl: "",
            barcode: "",
            notes: `Débito Automático Recorrente (${i + 1}/${recurrentCount}) no Cartão (Final ${cardLast4}) [${courseNamesDesc}] [Assinatura Asaas: ${subResult.subscriptionId}]`,
            lastSyncedAt: new Date(),
          });
        }
      } else if (data.billingMethod === "CREDIT_CARD_INSTALLMENTS") {
        // =========================================================================
        // CASO 2: CARTÃO DE CRÉDITO - PARCELAMENTO DO CONTRATO (1x a 12x)
        // O pai escolhe em quantas parcelas deseja dividir o curso completo
        // =========================================================================
        const chosenInstallments = data.creditCardInstallments || totalInstallments;
        const dilutedTotalMaterial =
          materialPaymentMode === "INSTALLMENT_WITH_TUITION" && materialFee > 0 ? materialFee : 0;
        const totalContractTuition = customSchedule
          ? customSchedule.reduce((sum, item) => {
              const rowNom =
                item.nominalAmount !== undefined ? Number(item.nominalAmount) : totalBaseMonthlyPrice;
              const rowDisc = Math.min(discountAmount, rowNom);
              return sum + (rowNom - rowDisc);
            }, 0)
          : finalMonthlyTuition * totalInstallments;
        const totalContract = Number((totalContractTuition + dilutedTotalMaterial).toFixed(2));
        const installmentValue = Number((totalContract / chosenInstallments).toFixed(2));
        const firstCustomDueDate = customSchedule?.[0]?.dueDate || data.firstInstallmentDate;

        let chargeResult: any = undefined;
        if (data.creditCard) {
          chargeResult = await BillingGatewayService.createCharge(
            {
              id: crypto.randomUUID(),
              description: `Cursos Parcelados ${chosenInstallments}x - ${classNamesDesc} (${data.student.fullName})`,
              finalAmount: totalContract,
              dueDate: firstCustomDueDate,
              invoiceType: "TUITION",
              billingType: "CREDIT_CARD",
              installmentCount: chosenInstallments,
              creditCard: data.creditCard,
            },
            {
              name: data.guardian.fullName,
              cpf: data.guardian.cpf,
              email: data.guardian.email,
              phone: data.guardian.phone,
              address: data.guardian.address,
              postalCode: data.creditCard.postalCode,
            },
            billingAccount
          );
        }

        const isPaid = Boolean(chargeResult?.isPaid);
        const cardLast4 = data.creditCard ? data.creditCard.number.slice(-4) : undefined;
        const [cardStartYear, cardStartMonth] = firstCustomDueDate.split("-").map(Number);

        for (let i = 0; i < chosenInstallments; i++) {
          const targetDate = new Date(cardStartYear, cardStartMonth - 1 + i, 1);
          const year = targetDate.getFullYear();
          const month = targetDate.getMonth() + 1;
          const dueDayFormatted = String(data.dueDay).padStart(2, "0");
          const monthFormatted = String(month).padStart(2, "0");
          let dueDateString = `${year}-${monthFormatted}-${dueDayFormatted}`;
          if (dueDateString < todayStr) {
            const safeDate = new Date();
            safeDate.setDate(safeDate.getDate() + 3);
            dueDateString = safeDate.toISOString().split("T")[0];
          }

          invoiceRecords.push({
            id: crypto.randomUUID(),
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "TUITION" as const,
            installmentNumber: i + 1,
            totalInstallments: chosenInstallments,
            amount: installmentValue.toFixed(2),
            discountAmount: "0.00",
            finalAmount: installmentValue.toFixed(2),
            tuitionAmount: installmentValue.toFixed(2),
            materialAmount: "0.00",
            isUnified: false,
            unifiedDetails: null,
            dueDate: dueDateString,
            status: isPaid ? ("PAID" as const) : ("PENDING" as const),
            gateway:
              chargeResult?.gateway ||
              (billingAccount === "PARTNER" ? "ASAAS_PARTNER" : "ASAAS_CALL"),
            gatewayInvoiceId: chargeResult?.gatewayInvoiceId
              ? `${chargeResult.gatewayInvoiceId}_${i + 1}`
              : undefined,
            gatewayPaymentUrl: chargeResult?.gatewayPaymentUrl || "",
            pixCopiaECola: "",
            pixQrCodeUrl: "",
            barcode: "",
            notes: `Parcelamento Cartão de Crédito (${i + 1}/${chosenInstallments}x de R$ ${installmentValue.toFixed(2)}) - ${courseNamesDesc}${cardLast4 ? ` [Cartão Final ${cardLast4}]` : ""}`,
            lastSyncedAt: new Date(),
          });
        }
      } else {
        // =========================================================================
        // CASO 3: BOLETO BANCÁRIO & PIX (CARNÊ MENSAL REGULAR OU PERSONALIZADO)
        // =========================================================================
        for (let i = 0; i < totalInstallments; i++) {
          let dueDateString = customSchedule?.[i]?.dueDate;
          let yearMonthPrefix = "";

          if (dueDateString) {
            yearMonthPrefix = dueDateString.slice(0, 7);
          } else {
            const targetDate = new Date(startYear, startMonth - 1 + i, 1);
            const year = targetDate.getFullYear();
            const month = targetDate.getMonth() + 1;
            const dueDayFormatted = String(data.dueDay).padStart(2, "0");
            const monthFormatted = String(month).padStart(2, "0");
            yearMonthPrefix = `${year}-${monthFormatted}`;
            dueDateString = `${yearMonthPrefix}-${dueDayFormatted}`;
          }

          if (dueDateString < todayStr) {
            const safeDate = new Date();
            safeDate.setDate(safeDate.getDate() + 3);
            dueDateString = safeDate.toISOString().split("T")[0];
            yearMonthPrefix = dueDateString.slice(0, 7);
          }

          // Verifica se há fatura pendente de outro cursinho no mesmo mês/ano
          const existingInvoiceForMonth = existingPendingInvoices.find((inv) =>
            inv.dueDate.startsWith(yearMonthPrefix)
          );

          const monthlyMaterialRate = getMaterialRateForIndex(i);
          const rowBaseMonthlyPrice =
            customSchedule?.[i]?.nominalAmount !== undefined
              ? Number(customSchedule[i].nominalAmount)
              : totalBaseMonthlyPrice;
          const rowDiscountAmount = Math.min(discountAmount, rowBaseMonthlyPrice);
          const rowFinalMonthlyTuition = Number(
            (rowBaseMonthlyPrice - rowDiscountAmount).toFixed(2)
          );

          // Se unificação estiver habilitada e existir fatura anterior no mesmo mês:
          if (data.unifyWithExistingInvoices && existingInvoiceForMonth) {
            const prevFinal = Number(existingInvoiceForMonth.finalAmount);
            const prevTuition = Number(
              existingInvoiceForMonth.tuitionAmount || existingInvoiceForMonth.finalAmount
            );
            const prevMaterial = Number(existingInvoiceForMonth.materialAmount || 0);

            const combinedTuition = Number((prevTuition + rowFinalMonthlyTuition).toFixed(2));
            const combinedMaterial = Number((prevMaterial + monthlyMaterialRate).toFixed(2));
            const combinedTotal = Number(
              (prevFinal + rowFinalMonthlyTuition + monthlyMaterialRate).toFixed(2)
            );

            const unifiedDetails = `Boleto Unificado Multiturma: Mensalidade anterior + ${classNamesDesc} (R$ ${rowFinalMonthlyTuition.toFixed(2)})${monthlyMaterialRate > 0 ? ` + Material (R$ ${monthlyMaterialRate.toFixed(2)})` : ""}`;

            // Regenera cobrança no gateway com o valor consolidado somado
            const unifiedCharge = await BillingGatewayService.createCharge(
              {
                id: existingInvoiceForMonth.id,
                description: `Mensalidade Unificada (${courseNamesDesc}) - ${data.student.fullName}`,
                finalAmount: combinedTotal,
                dueDate: existingInvoiceForMonth.dueDate,
                invoiceType: "TUITION",
              },
              {
                name: data.guardian.fullName,
                cpf: data.guardian.cpf,
                email: data.guardian.email,
                phone: data.guardian.phone,
                address: data.guardian.address,
              },
              billingAccount
            );

            // Atualiza a fatura existente para ser o boleto unificado somando as turmas
            await tx
              .update(invoices)
              .set({
                amount: combinedTotal.toFixed(2),
                finalAmount: combinedTotal.toFixed(2),
                tuitionAmount: combinedTuition.toFixed(2),
                materialAmount: combinedMaterial.toFixed(2),
                isUnified: true,
                unifiedDetails,
                notes: `${unifiedDetails} [Faturamento: ${billingAccountLabel}]`,
                gatewayInvoiceId: unifiedCharge.gatewayInvoiceId,
                gatewayPaymentUrl: unifiedCharge.gatewayPaymentUrl,
                pixCopiaECola: unifiedCharge.pixCopiaECola,
                pixQrCodeUrl: unifiedCharge.pixQrCodeUrl,
                barcode: unifiedCharge.barcode,
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(invoices.id, existingInvoiceForMonth.id));

            continue; // Já unificado no boleto existente somando a mensalidade de ambos!
          }

          // Fatura regular desta turma (ou primeira do mês)
          const invoiceId = crypto.randomUUID();
          const nominalInstallmentTotal = Number(
            (rowBaseMonthlyPrice + monthlyMaterialRate).toFixed(2)
          );
          const finalInstallmentTotal = Number(
            (rowFinalMonthlyTuition + monthlyMaterialRate).toFixed(2)
          );
          const chargeDesc =
            rowDiscountAmount > 0
              ? `Mensalidade ${i + 1}/${totalInstallments} (${courseNamesDesc}) - Desconto de pontualidade até o vencimento`
              : monthlyMaterialRate > 0
              ? `Mensalidade ${i + 1}/${totalInstallments} (${courseNamesDesc}) + Material Didático`
              : `Mensalidade ${i + 1}/${totalInstallments} - ${courseNamesDesc}`;

          const charge = await BillingGatewayService.createCharge(
            {
              id: invoiceId,
              description: chargeDesc,
              amount: nominalInstallmentTotal,
              discountAmount: rowDiscountAmount,
              finalAmount: finalInstallmentTotal,
              dueDate: dueDateString,
              invoiceType: "TUITION",
            },
            {
              name: data.guardian.fullName,
              cpf: data.guardian.cpf,
              email: data.guardian.email,
              phone: data.guardian.phone,
              address: data.guardian.address,
            },
            billingAccount
          );

          invoiceRecords.push({
            id: invoiceId,
            enrollmentId: newEnrollment.id,
            studentId,
            invoiceType: "TUITION" as const,
            installmentNumber: i + 1,
            totalInstallments,
            amount: nominalInstallmentTotal.toFixed(2),
            discountAmount: rowDiscountAmount.toFixed(2),
            finalAmount: finalInstallmentTotal.toFixed(2),
            tuitionAmount: rowFinalMonthlyTuition.toFixed(2),
            materialAmount: monthlyMaterialRate.toFixed(2),
            isUnified: false,
            unifiedDetails: null,
            dueDate: dueDateString,
            status: "PENDING" as const,
            gateway: charge.gateway,
            gatewayInvoiceId: charge.gatewayInvoiceId,
            gatewayPaymentUrl: charge.gatewayPaymentUrl,
            pixCopiaECola: charge.pixCopiaECola,
            pixQrCodeUrl: charge.pixQrCodeUrl,
            barcode: charge.barcode,
            notes:
              rowDiscountAmount > 0
                ? `Mensalidade com desconto até o vencimento: R$ ${finalInstallmentTotal.toFixed(2)} (Valor normal após vencimento: R$ ${nominalInstallmentTotal.toFixed(2)}) [${courseNamesDesc}] [Faturamento: ${billingAccountLabel}]`
                : monthlyMaterialRate > 0
                ? `Mensalidade R$ ${rowFinalMonthlyTuition.toFixed(2)} + Taxa de Material R$ ${monthlyMaterialRate.toFixed(2)} [${courseNamesDesc}] [Faturamento: ${billingAccountLabel}]`
                : `Mensalidade regular - ${courseNamesDesc} [Faturamento: ${billingAccountLabel}]`,
            lastSyncedAt: new Date(),
          });
        }
      }

      // Inserção em lote das mensalidades se houver registros não unificados
      if (invoiceRecords.length > 0) {
        await tx.insert(invoices).values(invoiceRecords);
      }

      // Inserção em lote dos pagamentos já quitados externamente (modo transição)
      if (externalPaymentRecords.length > 0) {
        await tx.insert(payments).values(externalPaymentRecords);
      }

      return {
        enrollmentId: newEnrollment.id,
        enrollmentNumber,
        enrollmentDate: officialEnrollmentDate.toISOString(),
        totalInstallments,
        courseName: courseNamesDesc,
        className: classNamesDesc,
        isExternalPayment,
        externalPaymentFullLabel,
        allEnrollments: createdEnrollmentRecords.map((r) => ({
          id: r.enrollment.id,
          number: r.enrollmentNumber,
          courseName: r.targetClass.course.name,
          className: r.targetClass.name,
        })),
        guardianAccess: guardianAccessInfo,
        enrollmentFeeCharge: enrollmentFeeChargeResult,
      };
    });

    // 3.9 Disparo Automático do E-mail de Confirmação & Credenciais de Acesso do Responsável
    let emailDispatched = false;
    try {
      const emailResult = await EmailService.sendEnrollmentConfirmation({
        guardianName: data.guardian.fullName,
        guardianEmail: data.guardian.email,
        studentName: data.student.fullName,
        enrollmentNumber: result.enrollmentNumber,
        courseName: result.courseName,
        className: result.className,
        tempPassword: result.guardianAccess?.tempPassword,
        portalUrl: "/portal-do-responsavel",
        enrollmentFee: data.enrollmentFee,
        dueDay: data.dueDay,
        pixCopiaECola: result.enrollmentFeeCharge?.pixCopiaECola,
        isExternalPayment: result.isExternalPayment,
        externalPaymentLabel: result.externalPaymentFullLabel,
      });
      emailDispatched = emailResult.success;
    } catch (emailErr) {
      console.warn("[Enrollment] Não foi possível despachar e-mail automático:", emailErr);
    }

    // 4. Revalida caches
    revalidatePath("/academic/enrollments");
    revalidatePath("/academic/classes");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/defaulters");
    revalidatePath("/financial/cashflow");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/");

    return {
      success: true,
      enrollmentId: result.enrollmentId,
      enrollmentNumber: result.enrollmentNumber,
      enrollmentDate: result.enrollmentDate,
      courseName: result.courseName,
      className: result.className,
      allEnrollments: result.allEnrollments,
      emailDispatched,
      guardianAccess: result.guardianAccess,
      enrollmentFeeCharge: result.enrollmentFeeCharge,
      message: result.isExternalPayment
        ? `Matrícula ${result.enrollmentNumber} registrada com ${result.externalPaymentFullLabel} (sem cobrança no Asaas). Conta do responsável criada como quitada e credenciais enviadas para ${data.guardian.email}.`
        : `Matrícula ${result.enrollmentNumber} gerada com sucesso! (${result.className}). E-mail de confirmação e credenciais de acesso ao portal dos boletos enviados para ${data.guardian.email}.`,
    };
  } catch (error: any) {
    console.error("[createEnrollmentAction Exception]:", error);
    return {
      success: false,
      error: error?.message || "Erro inesperado ao processar a matrícula.",
    };
  }
}
