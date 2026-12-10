"use server";

import { db } from "@/db";
import {
  classes,
  courses,
  enrollments,
  invoices,
  payments,
  classTransfers,
  lessons,
  attendance,
  classTeachers,
} from "@/db/schema";
import { eq, inArray, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { AsaasService } from "@/modules/financial/services/asaas.service";

const createClassSchema = z
  .object({
    courseMode: z.enum(["EXISTING", "NEW"]).default("NEW"),
    courseId: z.string().optional(),
    newCourseName: z.string().optional(),
    newCoursePrice: z.coerce.number().optional(),
    newCourseDurationMonths: z.coerce.number().optional(),
    name: z.string().min(3, "O nome da turma deve ter no mínimo 3 caracteres."),
    shift: z.enum(["MORNING", "AFTERNOON", "NIGHT", "FULL_TIME"]),
    room: z.string().min(1, "A sala/ambiente é obrigatória."),
    capacity: z.coerce.number().min(1, "A capacidade deve ser de no mínimo 1 aluno."),
    startDate: z.string().min(10, "Data de início inválida."),
    endDate: z.string().min(10, "Data de término inválida."),
  })
  .superRefine((data, ctx) => {
    if (data.courseMode === "EXISTING") {
      if (!data.courseId || !z.string().uuid().safeParse(data.courseId).success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Selecione um curso válido.",
          path: ["courseId"],
        });
      }
    } else {
      if (!data.newCourseName || data.newCourseName.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe o nome do curso (mínimo 3 caracteres).",
          path: ["newCourseName"],
        });
      }
      if (data.newCoursePrice === undefined || Number.isNaN(data.newCoursePrice) || data.newCoursePrice < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe uma mensalidade padrão válida.",
          path: ["newCoursePrice"],
        });
      }
    }
  });

export type CreateClassInput = z.infer<typeof createClassSchema>;

function canManageClasses(role?: string | null) {
  return Boolean(role && role !== "GUARDIAN");
}

/**
 * Criação de Turma (permite vincular a curso existente ou criar um novo curso independente)
 * Liberado para toda a equipe da escola (Admin, Secretaria e Professores)
 */
export async function createClassAction(input: CreateClassInput) {
  try {
    const session = await auth();

    if (!session?.user || !canManageClasses(session.user.role)) {
      return {
        success: false,
        error: "Acesso não autorizado. Faça login com uma conta da instituição para criar turmas.",
      };
    }

    const validated = createClassSchema.parse(input);

    const created = await db.transaction(async (tx) => {
      let targetCourseId = validated.courseId || "";

      if (validated.courseMode === "NEW") {
        const courseName = (validated.newCourseName || validated.name).trim();
        const slugPrefix = courseName
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-zA-Z0-9]+/g, "-")
          .replace(/^-|-$/g, "")
          .toUpperCase()
          .slice(0, 18);
        const uniqueSuffix = Math.floor(1000 + Math.random() * 9000);
        const courseCode = `${slugPrefix || "CURSO"}-${uniqueSuffix}`;

        const [newCourse] = await tx
          .insert(courses)
          .values({
            name: courseName,
            code: courseCode,
            durationMonths: Math.max(1, validated.newCourseDurationMonths || 10),
            basePrice: Number(validated.newCoursePrice || 0).toFixed(2),
            defaultEnrollmentFee: "0.00",
            isActive: true,
          })
          .returning();

        targetCourseId = newCourse.id;
      }

      const [newClass] = await tx
        .insert(classes)
        .values({
          courseId: targetCourseId,
          name: validated.name.trim(),
          shift: validated.shift,
          room: validated.room.trim(),
          capacity: validated.capacity,
          startDate: validated.startDate,
          endDate: validated.endDate,
          isActive: true,
        })
        .returning();

      return newClass;
    });

    revalidatePath("/academic/classes");
    revalidatePath("/academic/enrollments/new");
    revalidatePath("/academic/students");
    revalidatePath("/academic/attendance");
    revalidatePath("/academic/attendance/print");
    revalidatePath("/dashboard");

    return {
      success: true,
      classId: created.id,
      message: `Turma "${created.name}" criada com sucesso!`,
    };
  } catch (error: any) {
    console.error("[createClassAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao criar turma. Verifique os dados enviados.",
    };
  }
}

/**
 * Exclusão Completa de Turma e registros vinculados do banco de dados
 * Liberado para toda a equipe da escola (Admin, Secretaria e Professores)
 */
export async function deleteClassAction(classId: string) {
  try {
    const session = await auth();

    if (!session?.user || !canManageClasses(session.user.role)) {
      return {
        success: false,
        error: "Acesso não autorizado. Faça login com uma conta da instituição para apagar turmas.",
      };
    }

    if (!classId) {
      return {
        success: false,
        error: "Identificador da turma inválido.",
      };
    }

    // 1. Verifica se a turma existe
    const targetClass = await db.query.classes.findFirst({
      where: eq(classes.id, classId),
    });

    if (!targetClass) {
      return {
        success: false,
        error: "Turma não encontrada no banco de dados.",
      };
    }

    // 2. Coleta cobranças pendentes no Asaas vinculadas a esta turma para cancelar no gateway
    const classEnrollmentsForGateway = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(eq(enrollments.classId, classId));

    const gatewayEnrollmentIds = classEnrollmentsForGateway.map((e) => e.id);
    if (gatewayEnrollmentIds.length > 0) {
      const linkedInvoices = await db
        .select({
          id: invoices.id,
          status: invoices.status,
          gateway: invoices.gateway,
          gatewayInvoiceId: invoices.gatewayInvoiceId,
        })
        .from(invoices)
        .where(inArray(invoices.enrollmentId, gatewayEnrollmentIds));

      for (const inv of linkedInvoices) {
        if (
          (inv.status === "PENDING" || inv.status === "OVERDUE") &&
          inv.gatewayInvoiceId &&
          inv.gatewayInvoiceId.startsWith("pay_") &&
          !/_\d+$/.test(inv.gatewayInvoiceId)
        ) {
          const account = inv.gateway?.toUpperCase().includes("PARTNER") ? "PARTNER" : "CALL";
          if (AsaasService.isConfigured(account)) {
            try {
              await AsaasService.deletePayment(inv.gatewayInvoiceId, account);
            } catch (asaasErr) {
              console.warn(
                `[deleteClassAction] Não foi possível cancelar cobrança ${inv.gatewayInvoiceId} no Asaas:`,
                asaasErr
              );
            }
          }
        }
      }
    }

    // 3. Exclui em transação atômica todas as dependências da turma no banco de dados
    await db.transaction(async (tx) => {
      // Remove transferências que citam essa turma
      await tx
        .delete(classTransfers)
        .where(
          or(
            eq(classTransfers.fromClassId, classId),
            eq(classTransfers.toClassId, classId)
          )
        );

      // Remove matrículas, faturas e pagamentos ligados a essa turma
      const classEnrollments = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(eq(enrollments.classId, classId));

      const enrollmentIds = classEnrollments.map((e) => e.id);

      if (enrollmentIds.length > 0) {
        const classInvoices = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(inArray(invoices.enrollmentId, enrollmentIds));

        const invoiceIds = classInvoices.map((inv) => inv.id);

        if (invoiceIds.length > 0) {
          await tx.delete(payments).where(inArray(payments.invoiceId, invoiceIds));
          await tx.delete(invoices).where(inArray(invoices.id, invoiceIds));
        }

        await tx
          .delete(enrollments)
          .where(inArray(enrollments.id, enrollmentIds));
      }

      // Remove aulas, chamadas e professores vinculados
      const classLessons = await tx
        .select({ id: lessons.id })
        .from(lessons)
        .where(eq(lessons.classId, classId));

      const lessonIds = classLessons.map((l) => l.id);
      if (lessonIds.length > 0) {
        await tx.delete(attendance).where(inArray(attendance.lessonId, lessonIds));
        await tx.delete(lessons).where(inArray(lessons.id, lessonIds));
      }

      await tx.delete(classTeachers).where(eq(classTeachers.classId, classId));

      // Por fim, remove a turma do banco de dados
      await tx.delete(classes).where(eq(classes.id, classId));
    });

    revalidatePath("/academic/classes");
    revalidatePath("/academic/enrollments/new");
    revalidatePath("/academic/students");
    revalidatePath("/academic/attendance");
    revalidatePath("/academic/attendance/print");
    revalidatePath("/financial/invoices");
    revalidatePath("/financial/defaulters");
    revalidatePath("/financial/cashflow");
    revalidatePath("/portal-do-responsavel");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Turma "${targetClass.name}" excluída permanentemente do banco de dados!`,
    };
  } catch (error: any) {
    console.error("[deleteClassAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao excluir turma.",
    };
  }
}

const updateClassAndCourseSchema = z.object({
  classId: z.string().uuid("Identificador da turma inválido."),
  courseId: z.string().uuid("Identificador do curso inválido."),
  courseName: z.string().min(3, "O nome do curso deve ter no mínimo 3 caracteres."),
  courseBasePrice: z.coerce.number().min(0, "Mensalidade não pode ser negativa."),
  courseDurationMonths: z.coerce.number().int().min(1, "Duração mínima é 1 mês."),
  className: z.string().min(3, "O nome da turma deve ter no mínimo 3 caracteres."),
  shift: z.enum(["MORNING", "AFTERNOON", "NIGHT", "FULL_TIME"]),
  room: z.string().min(1, "A sala/ambiente é obrigatória."),
  capacity: z.coerce.number().int().min(1, "A capacidade deve ser de no mínimo 1 aluno."),
  startDate: z.string().min(10, "Data de início inválida."),
  endDate: z.string().min(10, "Data de término inválida."),
  isActive: z.boolean().default(true),
});

export type UpdateClassAndCourseInput = z.infer<typeof updateClassAndCourseSchema>;

/**
 * Edição de Curso e Turma após criados
 * Liberado para toda a equipe da escola (Admin, Secretaria e Professores)
 */
export async function updateClassAndCourseAction(input: UpdateClassAndCourseInput) {
  try {
    const session = await auth();

    if (!session?.user || !canManageClasses(session.user.role)) {
      return {
        success: false,
        error: "Acesso não autorizado para editar cursos e turmas.",
      };
    }

    const validated = updateClassAndCourseSchema.parse(input);

    await db.transaction(async (tx) => {
      await tx
        .update(courses)
        .set({
          name: validated.courseName.trim(),
          basePrice: Number(validated.courseBasePrice).toFixed(2),
          durationMonths: validated.courseDurationMonths,
          updatedAt: new Date(),
        })
        .where(eq(courses.id, validated.courseId));

      await tx
        .update(classes)
        .set({
          name: validated.className.trim(),
          shift: validated.shift,
          room: validated.room.trim(),
          capacity: validated.capacity,
          startDate: validated.startDate,
          endDate: validated.endDate,
          isActive: validated.isActive,
          updatedAt: new Date(),
        })
        .where(eq(classes.id, validated.classId));
    });

    revalidatePath("/academic/classes");
    revalidatePath("/academic/enrollments/new");
    revalidatePath("/academic/students");
    revalidatePath("/academic/attendance");
    revalidatePath("/academic/attendance/print");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Curso e turma "${validated.className.trim()}" atualizados com sucesso!`,
    };
  } catch (error: any) {
    console.error("[updateClassAndCourseAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao atualizar curso e turma.",
    };
  }
}
