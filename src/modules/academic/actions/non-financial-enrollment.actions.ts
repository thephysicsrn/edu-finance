"use server";

import { db } from "@/db";
import { classes, enrollments, students } from "@/db/schema";
import { auth } from "@/lib/auth";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { randomInt } from "crypto";

const nonFinancialEnrollmentSchema = z.object({
  fullName: z.string().trim().min(3, "Informe o nome completo do aluno."),
  classId: z.string().uuid("Selecione uma turma válida."),
  cpf: z.string().trim().optional(),
  birthDate: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().optional(),
});

export type NonFinancialEnrollmentInput = z.infer<typeof nonFinancialEnrollmentSchema>;

export type NonFinancialEnrollmentResponse =
  | {
      success: true;
      enrollmentId: string;
      enrollmentNumber: string;
      studentId: string;
      studentName: string;
      classId: string;
    }
  | {
      success: false;
      error: string;
    };

export async function createNonFinancialEnrollmentAction(
  rawInput: NonFinancialEnrollmentInput
): Promise<NonFinancialEnrollmentResponse> {
  try {
    const session = await auth();
    if (!session?.user) {
      return { success: false, error: "Sessão expirada. Faça login novamente." };
    }

    const role = (session.user as { role?: string }).role;
    if (role !== "ADMIN" && role !== "SECRETARY") {
      return {
        success: false,
        error: "Você não tem permissão para realizar este cadastro.",
      };
    }

    const parsed = nonFinancialEnrollmentSchema.safeParse(rawInput);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Dados inválidos.";
      return { success: false, error: firstIssue };
    }

    const { fullName, classId, cpf, birthDate, phone, email } = parsed.data;

    const cleanCpf = cpf ? cpf.replace(/\D/g, "") : "";
    if (cleanCpf.length > 0 && cleanCpf.length !== 11) {
      return { success: false, error: "O CPF informado deve conter 11 dígitos." };
    }

    const cleanEmail = email?.trim().toLowerCase() || "";
    if (cleanEmail && !z.string().email().safeParse(cleanEmail).success) {
      return { success: false, error: "E-mail informado é inválido." };
    }

    const validBirthDate =
      birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? birthDate : "2000-01-01";

    const cleanPhone = phone?.trim() || null;

    const result = await db.transaction(async (tx) => {
      const classRecord = await tx.query.classes.findFirst({
        where: eq(classes.id, classId),
        with: {
          enrollments: {
            where: eq(enrollments.status, "ACTIVE"),
            columns: { id: true },
          },
        },
      });

      if (!classRecord) {
        throw new Error("Turma selecionada não foi encontrada.");
      }

      if (!classRecord.isActive) {
        throw new Error("Esta turma está inativa e não aceita novos cadastros.");
      }

      if (classRecord.enrollments.length >= classRecord.capacity) {
        throw new Error(
          `A turma "${classRecord.name}" atingiu a capacidade máxima (${classRecord.capacity} vagas).`
        );
      }

      let studentId: string | null = null;
      let studentName = fullName;

      if (cleanCpf.length === 11) {
        const existingStudent = await tx.query.students.findFirst({
          where: eq(students.cpf, cleanCpf),
        });
        if (existingStudent) {
          studentId = existingStudent.id;
          studentName = existingStudent.fullName;
        }
      }

      if (!studentId) {
        const [newStudent] = await tx
          .insert(students)
          .values({
            guardianId: null,
            fullName,
            cpf: cleanCpf.length === 11 ? cleanCpf : null,
            birthDate: validBirthDate,
            phone: cleanPhone,
            email: cleanEmail || null,
            notes: "Cadastro sem gestão financeira (apenas frequência)",
          })
          .returning();

        studentId = newStudent.id;
        studentName = newStudent.fullName;
      }

      const existingEnrollment = await tx.query.enrollments.findFirst({
        where: and(
          eq(enrollments.studentId, studentId),
          eq(enrollments.classId, classId)
        ),
      });

      if (existingEnrollment) {
        throw new Error(
          `O aluno "${studentName}" já está cadastrado na turma "${classRecord.name}".`
        );
      }

      const year = new Date().getFullYear();
      const salt = randomInt(1000, 9999);
      const enrollmentNumber = `FREQ-${year}-${salt}`;

      const [newEnrollment] = await tx
        .insert(enrollments)
        .values({
          enrollmentNumber,
          studentId,
          classId,
          status: "ACTIVE",
          enrollmentFee: "0.00",
          isFeePaid: true,
          materialFee: "0.00",
          materialInstallments: 1,
          discountPercentage: "0.00",
          discountReason: "Cadastro sem Gestão Financeira (Apenas Frequência)",
          confirmedAt: new Date(),
        })
        .returning();

      return {
        enrollmentId: newEnrollment.id,
        enrollmentNumber: newEnrollment.enrollmentNumber,
        studentId,
        studentName,
        classId,
      };
    });

    revalidatePath("/academic/attendance/print");
    revalidatePath("/academic/attendance");
    revalidatePath("/academic/students");
    revalidatePath("/academic/classes");
    revalidatePath("/academic/attendance-students");

    return {
      success: true,
      ...result,
    };
  } catch (err: unknown) {
    console.error("[NonFinancialEnrollment] Erro ao cadastrar:", err);
    const message =
      err instanceof Error ? err.message : "Erro ao cadastrar aluno para frequência.";
    return { success: false, error: message };
  }
}
