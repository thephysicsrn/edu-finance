"use server";

import { db } from "@/db";
import { classes, courses, enrollments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";

const createClassSchema = z.object({
  courseId: z.string().uuid("Curso selecionado inválido."),
  name: z.string().min(3, "O nome da turma deve ter no mínimo 3 caracteres."),
  shift: z.enum(["MORNING", "AFTERNOON", "NIGHT", "FULL_TIME"]),
  room: z.string().min(1, "A sala/ambiente é obrigatória."),
  capacity: z.coerce.number().min(1, "A capacidade deve ser de no mínimo 1 aluno."),
  startDate: z.string().min(10, "Data de início inválida."),
  endDate: z.string().min(10, "Data de término inválida."),
});

export type CreateClassInput = z.infer<typeof createClassSchema>;

/**
 * Criação de Turma — Exclusivo para Coordenação (ADMIN)
 */
export async function createClassAction(input: CreateClassInput) {
  try {
    const session = await auth();

    // Apenas a Coordenação (ADMIN) pode criar turmas
    if (session?.user?.role !== "ADMIN") {
      return {
        success: false,
        error: "Acesso não autorizado. Apenas a Coordenação tem permissão para criar turmas.",
      };
    }

    const validated = createClassSchema.parse(input);

    const [newClass] = await db
      .insert(classes)
      .values({
        courseId: validated.courseId,
        name: validated.name,
        shift: validated.shift,
        room: validated.room,
        capacity: validated.capacity,
        startDate: validated.startDate,
        endDate: validated.endDate,
        isActive: true,
      })
      .returning();

    revalidatePath("/academic/classes");
    revalidatePath("/academic/enrollments/new");
    revalidatePath("/academic/students");
    revalidatePath("/dashboard");

    return {
      success: true,
      classId: newClass.id,
      message: `Turma "${newClass.name}" criada com sucesso!`,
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
 * Exclusão de Turma — Exclusivo para Coordenação (ADMIN)
 */
export async function deleteClassAction(classId: string) {
  try {
    const session = await auth();

    // Apenas a Coordenação (ADMIN) pode excluir turmas
    if (session?.user?.role !== "ADMIN") {
      return {
        success: false,
        error: "Acesso não autorizado. Apenas a Coordenação tem permissão para excluir turmas.",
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

    // 2. Trava de Segurança: Não permite excluir turmas que já possuem alunos matriculados
    const activeEnrollments = await db.query.enrollments.findMany({
      where: eq(enrollments.classId, classId),
    });

    if (activeEnrollments.length > 0) {
      return {
        success: false,
        error: `Não é possível excluir a turma "${targetClass.name}" pois ela possui ${activeEnrollments.length} aluno(s) vinculado(s). Transfira os alunos antes de prosseguir com a exclusão.`,
      };
    }

    // 3. Exclui a turma
    await db.delete(classes).where(eq(classes.id, classId));

    revalidatePath("/academic/classes");
    revalidatePath("/academic/enrollments/new");
    revalidatePath("/academic/students");
    revalidatePath("/dashboard");

    return {
      success: true,
      message: `Turma "${targetClass.name}" excluída com sucesso!`,
    };
  } catch (error: any) {
    console.error("[deleteClassAction error]:", error);
    return {
      success: false,
      error: error?.message || "Erro ao excluir turma.",
    };
  }
}
