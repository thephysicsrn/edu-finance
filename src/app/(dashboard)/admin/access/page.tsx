import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { guardians, users } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  AccessManagementDashboard,
  type AccessHealthStatus,
  type AccessRecordItem,
} from "@/modules/admin/components/access-management-dashboard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Acessos e Senhas - Edu.Finance",
};

export default async function AccessManagementPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const role = session.user.role;
  if (role !== "ADMIN" && role !== "SECRETARY") {
    redirect("/dashboard");
  }

  const [allGuardians, allUsers] = await Promise.all([
    db.query.guardians.findMany({
      orderBy: [asc(guardians.fullName)],
      with: {
        students: {
          columns: {
            id: true,
            fullName: true,
          },
        },
      },
    }),
    db.query.users.findMany({
      orderBy: [asc(users.name)],
      columns: {
        id: true,
        name: true,
        email: true,
        role: true,
        isActive: true,
        passwordHash: true,
      },
    }),
  ]);

  const usersByEmail = new Map(
    allUsers.map((u) => [u.email.trim().toLowerCase(), u])
  );
  const linkedUserIds = new Set<string>();
  const records: AccessRecordItem[] = [];

  for (const g of allGuardians) {
    const guardianEmail = g.email?.trim().toLowerCase() || "";
    const linkedUser = guardianEmail ? usersByEmail.get(guardianEmail) : undefined;
    if (linkedUser) {
      linkedUserIds.add(linkedUser.id);
    }

    const loginEmail = linkedUser?.email?.trim().toLowerCase() || guardianEmail;
    const hasPassword = Boolean(linkedUser?.passwordHash);
    const isActive = linkedUser ? linkedUser.isActive : false;

    let status: AccessHealthStatus = "OK";
    if (!linkedUser) {
      status = "NO_USER";
    } else if (!isActive) {
      status = "INACTIVE";
    } else if (!hasPassword) {
      status = "NO_PASSWORD";
    } else if (guardianEmail && linkedUser.email.trim().toLowerCase() !== guardianEmail) {
      status = "EMAIL_MISMATCH";
    }

    records.push({
      key: `guardian-${g.id}`,
      kind: "GUARDIAN",
      guardianId: g.id,
      userId: linkedUser?.id,
      name: g.fullName,
      loginEmail,
      guardianEmail,
      cpf: g.cpf,
      phone: g.phone,
      role: linkedUser?.role ?? "GUARDIAN",
      isActive,
      hasPassword,
      status,
      students: g.students.map((s) => s.fullName),
    });
  }

  for (const u of allUsers) {
    if (linkedUserIds.has(u.id)) continue;

    const hasPassword = Boolean(u.passwordHash);
    let status: AccessHealthStatus = "OK";
    if (!u.isActive) {
      status = "INACTIVE";
    } else if (!hasPassword) {
      status = "NO_PASSWORD";
    }

    records.push({
      key: `user-${u.id}`,
      kind: u.role === "GUARDIAN" ? "GUARDIAN" : "STAFF",
      userId: u.id,
      name: u.name,
      loginEmail: u.email,
      role: u.role,
      isActive: u.isActive,
      hasPassword,
      status,
      students: [],
    });
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Acessos e Senhas
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Verifique se os acessos dos responsáveis e da equipe estão ativos e redefina senhas quando necessário.
        </p>
      </div>

      <AccessManagementDashboard
        records={records}
        currentUserRole={role}
        currentUserId={session.user.id}
        isTiUser={
          session.user.email?.trim().toLowerCase() === "contato@edugrad.com.br" ||
          session.user.email?.trim().toLowerCase() === "ti@edfinance.com.br"
        }
      />
    </div>
  );
}
