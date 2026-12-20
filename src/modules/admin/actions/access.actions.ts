"use server";

import { db } from "@/db";
import { guardians, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { randomInt } from "crypto";
import { eq, ilike } from "drizzle-orm";
import { revalidatePath } from "next/cache";

function isTiEmail(email?: string | null): boolean {
  const normalized = email?.trim().toLowerCase();
  return normalized === "contato@edugrad.com.br" || normalized === "ti@edfinance.com.br";
}

function generateTempPassword(): string {
  const num = randomInt(1000, 9999);
  return `Call@${num}`;
}

export async function resetUserPasswordAction(input: {
  userId: string;
  newPassword?: string;
}): Promise<
  | { success: true; tempPassword: string; userName: string; userEmail: string }
  | { success: false; error: string }
> {
  try {
    const session = await auth();
    if (!session?.user) {
      return { success: false, error: "Sessão expirada. Faça login novamente." };
    }

    const currentRole = session.user.role;
    if (currentRole !== "ADMIN" && currentRole !== "SECRETARY") {
      return { success: false, error: "Sem permissão para redefinir senhas." };
    }

    const targetUser = await db.query.users.findFirst({
      where: eq(users.id, input.userId),
    });

    if (!targetUser) {
      return { success: false, error: "Usuário não encontrado." };
    }

    if (
      (targetUser.role === "ADMIN" || targetUser.role === "SECRETARY") &&
      !isTiEmail(session.user.email)
    ) {
      return {
        success: false,
        error: "Somente a equipe de TI pode redefinir a senha de usuários da Secretaria ou Administração.",
      };
    }

    const rawPassword = input.newPassword?.trim();
    const finalPassword =
      rawPassword && rawPassword.length > 0 ? rawPassword : generateTempPassword();

    if (finalPassword.length < 6) {
      return {
        success: false,
        error: "A nova senha deve ter no mínimo 6 caracteres.",
      };
    }

    const passwordHash = await bcrypt.hash(finalPassword, 10);

    await db
      .update(users)
      .set({
        passwordHash,
        isActive: true,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetUser.id));

    revalidatePath("/admin/access");

    return {
      success: true,
      tempPassword: finalPassword,
      userName: targetUser.name,
      userEmail: targetUser.email,
    };
  } catch (err: unknown) {
    console.error("[resetUserPasswordAction] Erro:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erro ao redefinir senha.",
    };
  }
}

export async function toggleUserActiveAction(input: {
  userId: string;
  isActive: boolean;
}): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const session = await auth();
    if (!session?.user) {
      return { success: false, error: "Sessão expirada. Faça login novamente." };
    }

    const currentRole = session.user.role;
    if (currentRole !== "ADMIN" && currentRole !== "SECRETARY") {
      return { success: false, error: "Sem permissão para alterar status de acesso." };
    }

    if (input.userId === session.user.id && !input.isActive) {
      return { success: false, error: "Você não pode desativar seu próprio usuário." };
    }

    const targetUser = await db.query.users.findFirst({
      where: eq(users.id, input.userId),
    });

    if (!targetUser) {
      return { success: false, error: "Usuário não encontrado." };
    }

    if (
      (targetUser.role === "ADMIN" || targetUser.role === "SECRETARY") &&
      !isTiEmail(session.user.email)
    ) {
      return {
        success: false,
        error: "Somente a equipe de TI pode alterar o acesso de usuários da Secretaria ou Administração.",
      };
    }

    await db
      .update(users)
      .set({
        isActive: input.isActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, targetUser.id));

    revalidatePath("/admin/access");
    return { success: true };
  } catch (err: unknown) {
    console.error("[toggleUserActiveAction] Erro:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erro ao atualizar status do usuário.",
    };
  }
}

export async function syncGuardianAccessAction(input: {
  guardianId: string;
}): Promise<
  | {
      success: true;
      message: string;
      tempPassword?: string;
      userEmail: string;
    }
  | { success: false; error: string }
> {
  try {
    const session = await auth();
    if (!session?.user) {
      return { success: false, error: "Sessão expirada. Faça login novamente." };
    }

    const currentRole = session.user.role;
    if (currentRole !== "ADMIN" && currentRole !== "SECRETARY") {
      return { success: false, error: "Sem permissão para sincronizar acessos." };
    }

    const guardian = await db.query.guardians.findFirst({
      where: eq(guardians.id, input.guardianId),
    });

    if (!guardian) {
      return { success: false, error: "Responsável não encontrado." };
    }

    const cleanEmail = guardian.email?.trim().toLowerCase();
    if (!cleanEmail) {
      return {
        success: false,
        error: "Este responsável não possui e-mail cadastrado para login.",
      };
    }

    const existingUser = await db.query.users.findFirst({
      where: ilike(users.email, cleanEmail),
    });

    // Caso 1: Já tem usuário com o mesmo e-mail — garante que está ativo e com senha
    if (existingUser) {
      const updates: {
        isActive: boolean;
        passwordHash?: string;
        updatedAt: Date;
      } = {
        isActive: true,
        updatedAt: new Date(),
      };

      let tempPassword: string | undefined;

      if (!existingUser.passwordHash) {
        tempPassword = generateTempPassword();
        updates.passwordHash = await bcrypt.hash(tempPassword, 10);
      }

      await db
        .update(users)
        .set(updates)
        .where(eq(users.id, existingUser.id));

      revalidatePath("/admin/access");
      return {
        success: true,
        message: "Acesso do responsável sincronizado e ativado.",
        tempPassword,
        userEmail: existingUser.email,
      };
    }

    // Caso 2: Não existe conta em users para o e-mail do responsável — cria agora
    const tempPassword = generateTempPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 10);

    await db.insert(users).values({
      name: guardian.fullName,
      email: cleanEmail,
      passwordHash,
      role: "GUARDIAN",
      isActive: true,
    });

    revalidatePath("/admin/access");
    return {
      success: true,
      message: "Conta de acesso criada para o responsável.",
      tempPassword,
      userEmail: cleanEmail,
    };
  } catch (err: unknown) {
    console.error("[syncGuardianAccessAction] Erro:", err);
    return {
      success: false,
      error: err instanceof Error ? err.message : "Erro ao sincronizar acesso.",
    };
  }
}
