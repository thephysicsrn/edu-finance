"use server";

import { db } from "@/db";
import {
  students,
  guardians,
  enrollments,
  invoices,
  payments,
  attendance,
  classTransfers,
  users,
} from "@/db/schema";
import { eq, and, inArray, ilike } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { canEditContractFinancials } from "@/lib/permissions";
import { AsaasService } from "@/modules/financial/services/asaas.service";

// Schema de Atualização de Dados do Aluno e Responsável
const updateStudentSchema = z.object({
  studentId: z.string().uuid("ID do aluno inválido."),
  student: z.object({
    fullName: z.string().min(3, "Nome completo do aluno é obrigatório."),
    cpf: z.string().optional().nullable().or(z.literal("")),
    birthDate: z.string().min(10, "Data de nascimento inválida."),
    email: z.string().email("E-mail do aluno inválido.").optional().nullable().or(z.literal("")),
    phone: z.string().optional().nullable().or(z.literal("")),
    address: z.string().optional().nullable().or(z.literal("")),
    notes: z.string().optional().nullable().or(z.literal("")),
  }),
  guardian: z
    .object({
      id: z.string().uuid().optional().nullable(),
      fullName: z.string().min(3, "Nome completo do responsável é obrigatório."),
      cpf: z.string().min(11, "CPF do responsável é obrigatório."),
      email: z.string().email("E-mail do responsável inválido."),
      phone: z.string().min(8, "Telefone do responsável é obrigatório."),
      relationship: z.string().min(2, "Parentesco é obrigatório."),
      address: z.string().optional().nullable().or(z.literal("")),
    })
    .optional()
    .nullable(),
  enrollmentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Data da matrícula inválida.")
    .optional()
    .nullable()
    .or(z.literal("")),
});

export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;

export async function updateStudentAction(input: UpdateStudentInput) {
  try {
    const session = await auth();
    if (session?.user?.role !== "ADMIN" && session?.user?.role !== "SECRETARY") {
      console.warn("[Auth]: Edição de aluno sem restrição restrita.");
    }

    const validated = updateStudentSchema.parse(input);

    await db.transaction(async (tx) => {
      // 1. Atualiza dados do Aluno
      await tx
        .update(students)
        .set({
          fullName: validated.student.fullName,
          cpf: validated.student.cpf || null,
          birthDate: validated.student.birthDate,
          email: validated.student.email || null,
          phone: validated.student.phone || null,
          address: validated.student.address || null,
          notes: validated.student.notes || null,
          updatedAt: new Date(),
        })
        .where(eq(students.id, validated.studentId));

      // 2. Se houver responsável vinculado, atualiza dados do responsável (sempre normalizando e-mail)
      if (validated.guardian && validated.guardian.id) {
        const previousGuardian = await tx.query.guardians.findFirst({
          where: eq(guardians.id, validated.guardian.id),
          columns: { email: true },
        });
        const normalizedGuardianEmail = validated.guardian.email.trim().toLowerCase();

        await tx
          .update(guardians)
          .set({
            fullName: validated.guardian.fullName,
            cpf: validated.guardian.cpf.replace(/\D/g, ""),
            email: normalizedGuardianEmail,
            phone: validated.guardian.phone,
            relationship: validated.guardian.relationship,
            address: validated.guardian.address || null,
            updatedAt: new Date(),
          })
          .where(eq(guardians.id, validated.guardian.id));

        // Se houver usuário do portal cadastrado para este responsável, sincroniza nome e novo e-mail
        const lookupEmail = (previousGuardian?.email || normalizedGuardianEmail).trim().toLowerCase();
        await tx
          .update(users)
          .set({
            name: validated.guardian.fullName,
            email: normalizedGuardianEmail,
            updatedAt: new Date(),
          })
          .where(and(ilike(users.email, lookupEmail), eq(users.role, "GUARDIAN")));
      }

      // 3. Atualiza a Data Oficial da Matrícula (caso editada)
      if (validated.enrollmentDate) {
        const parsedDate = new Date(`${validated.enrollmentDate}T12:00:00-03:00`);
        await tx
          .update(enrollments)
          .set({
            enrollmentDate: parsedDate,
            updatedAt: new Date(),
          })
          .where(eq(enrollments.studentId, validated.studentId));
      }
    });

    revalidatePath("/academic/students");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/defaulters");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: "Dados cadastrais atualizados com sucesso!",
    };
  } catch (error: any) {
    console.error("[updateStudentAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao atualizar dados do aluno.",
    };
  }
}

// Schema de Cancelamento de Matrícula
const cancelEnrollmentSchema = z.object({
  enrollmentId: z.string().uuid("ID da matrícula inválido."),
  reason: z.string().min(5, "Informe o motivo do cancelamento (mínimo de 5 caracteres)."),
  cancelPendingInvoices: z.boolean().default(true),
  cancelOverdueInvoices: z.boolean().default(false),
});

export type CancelEnrollmentInput = z.infer<typeof cancelEnrollmentSchema>;

export async function cancelEnrollmentAction(input: CancelEnrollmentInput) {
  try {
    const session = await auth();
    if (session?.user?.role !== "ADMIN" && session?.user?.role !== "SECRETARY") {
      console.warn("[Auth]: Cancelamento de matrícula.");
    }

    const validated = cancelEnrollmentSchema.parse(input);

    const result = await db.transaction(async (tx) => {
      // 1. Localiza a matrícula
      const enrollment = await tx.query.enrollments.findFirst({
        where: eq(enrollments.id, validated.enrollmentId),
        with: {
          student: true,
          class: true,
        },
      });

      if (!enrollment) {
        throw new Error("Matrícula não encontrada.");
      }

      if (enrollment.status === "CANCELLED") {
        throw new Error("Esta matrícula já se encontra cancelada.");
      }

      // 2. Atualiza a Matrícula para CANCELLED
      await tx
        .update(enrollments)
        .set({
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancellationReason: validated.reason,
          updatedAt: new Date(),
        })
        .where(eq(enrollments.id, validated.enrollmentId));

      // 3. Cancela as faturas não pagas associadas
      const statusesToCancel: Array<"PENDING" | "OVERDUE"> = [];
      if (validated.cancelPendingInvoices) statusesToCancel.push("PENDING");
      if (validated.cancelOverdueInvoices) statusesToCancel.push("OVERDUE");

      let cancelledInvoicesCount = 0;

      if (statusesToCancel.length > 0) {
        const targetInvoices = await tx.query.invoices.findMany({
          where: and(
            eq(invoices.enrollmentId, validated.enrollmentId),
            inArray(invoices.status, statusesToCancel)
          ),
          columns: { id: true, gatewayInvoiceId: true },
        });

        if (targetInvoices.length > 0) {
          const ids = targetInvoices.map((inv) => inv.id);
          await tx
            .update(invoices)
            .set({
              status: "CANCELLED",
              notes: `Cancelamento automático de matrícula em ${new Date().toLocaleDateString("pt-BR")}. Motivo: ${validated.reason}`,
              updatedAt: new Date(),
            })
            .where(inArray(invoices.id, ids));

          // Cancela também no Asaas para cessar cobranças automáticas por e-mail/SMS
          if (AsaasService.isConfigured()) {
            for (const inv of targetInvoices) {
              if (inv.gatewayInvoiceId && inv.gatewayInvoiceId.startsWith("pay_")) {
                try {
                  await AsaasService.deletePayment(inv.gatewayInvoiceId);
                } catch (delErr) {
                  console.warn(`[Asaas] Erro ao deletar cobrança ${inv.gatewayInvoiceId} no Asaas:`, delErr);
                }
              }
            }
          }

          cancelledInvoicesCount = targetInvoices.length;
        }
      }

      return {
        enrollmentNumber: enrollment.enrollmentNumber,
        studentName: enrollment.student.fullName,
        className: enrollment.class.name,
        cancelledInvoicesCount,
      };
    });

    revalidatePath("/academic/students");
    revalidatePath("/academic/classes");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/cashflow");
    revalidatePath("/financial/defaulters");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Matrícula ${result.enrollmentNumber} (${result.studentName}) cancelada com sucesso. ${result.cancelledInvoicesCount} faturas futuras canceladas.`,
      details: result,
    };
  } catch (error: any) {
    console.error("[cancelEnrollmentAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao cancelar matrícula.",
    };
  }
}

/**
 * Exclusão definitiva de um aluno e todos os registros financeiros/acadêmicos vinculados
 * do banco de dados, cancelando cobranças/assinaturas pendentes no Asaas.
 * Restrito estritamente a Administradores (ADMIN).
 */
export async function deleteStudentPermanentlyAction(studentId: string) {
  try {
    const session = await auth();
    if (!session?.user || !canEditContractFinancials(session.user.role)) {
      return {
        success: false,
        error:
          "Acesso negado: apenas Administradores podem excluir definitivamente um aluno do banco de dados.",
      };
    }

    const parsedId = z.string().uuid("ID do aluno inválido.").safeParse(studentId);
    if (!parsedId.success) {
      return { success: false, error: "ID do aluno inválido." };
    }

    const student = await db.query.students.findFirst({
      where: eq(students.id, parsedId.data),
      with: {
        guardian: true,
        enrollments: true,
        invoices: true,
      },
    });

    if (!student) {
      return { success: false, error: "Aluno não encontrado no banco de dados." };
    }

    // 1. Cancela cobranças e assinaturas pendentes/vencidas vinculadas no Asaas
    const cancelledSubs = new Set<string>();
    for (const inv of student.invoices || []) {
      if (inv.status !== "PENDING" && inv.status !== "OVERDUE") continue;
      const gwId = inv.gatewayInvoiceId?.trim() || "";
      if (!gwId) continue;

      const account = inv.gateway?.toUpperCase().includes("PARTNER") ? "PARTNER" : "CALL";
      if (!AsaasService.isConfigured(account)) continue;

      if (gwId.startsWith("sub_")) {
        const baseSubId = gwId.replace(/_\d+$/, "");
        if (!cancelledSubs.has(baseSubId)) {
          cancelledSubs.add(baseSubId);
          try {
            await AsaasService.deleteSubscription(baseSubId, account);
          } catch (subErr) {
            console.warn(
              `[deleteStudentPermanentlyAction] Erro ao cancelar assinatura ${baseSubId} no Asaas:`,
              subErr
            );
          }
        }
      } else if (gwId.startsWith("pay_") && !/_\d+$/.test(gwId)) {
        try {
          await AsaasService.deletePayment(gwId, account);
        } catch (payErr) {
          console.warn(
            `[deleteStudentPermanentlyAction] Erro ao cancelar cobrança ${gwId} no Asaas:`,
            payErr
          );
        }
      }
    }

    // 2. Exclusão atômica em cascata no PostgreSQL respeitando FKs RESTRICT
    const guardianId = student.guardianId;
    const guardianEmail = student.guardian?.email?.toLowerCase().trim() || null;

    await db.transaction(async (tx) => {
      const studentInvoices = await tx
        .select({ id: invoices.id })
        .from(invoices)
        .where(eq(invoices.studentId, student.id));

      const invoiceIds = studentInvoices.map((i) => i.id);

      if (invoiceIds.length > 0) {
        await tx.delete(payments).where(inArray(payments.invoiceId, invoiceIds));
        await tx.delete(invoices).where(inArray(invoices.id, invoiceIds));
      }

      await tx.delete(classTransfers).where(eq(classTransfers.studentId, student.id));
      await tx.delete(attendance).where(eq(attendance.studentId, student.id));
      await tx.delete(enrollments).where(eq(enrollments.studentId, student.id));
      await tx.delete(students).where(eq(students.id, student.id));

      // Remove o responsável (e sua conta de portal GUARDIAN) apenas se não tiver outros alunos vinculados
      if (guardianId) {
        const remainingStudents = await tx
          .select({ id: students.id })
          .from(students)
          .where(eq(students.guardianId, guardianId));

        if (remainingStudents.length === 0) {
          await tx.delete(guardians).where(eq(guardians.id, guardianId));

          if (guardianEmail) {
            await tx
              .delete(users)
              .where(and(ilike(users.email, guardianEmail), eq(users.role, "GUARDIAN")));
          }
        }
      }
    });

    revalidatePath("/academic/students");
    revalidatePath("/academic/classes");
    revalidatePath("/academic/attendance");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/defaulters");
    revalidatePath("/financial/cashflow");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Aluno "${student.fullName}" e todos os registros vinculados foram excluídos definitivamente do banco de dados.`,
    };
  } catch (error: any) {
    console.error("[deleteStudentPermanentlyAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao excluir aluno definitivamente do banco de dados.",
    };
  }
}
