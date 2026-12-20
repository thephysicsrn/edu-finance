"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  KeyRound,
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Shield,
  Users,
  Copy,
  Check,
  Power,
  Loader2,
  X,
} from "lucide-react";
import {
  resetUserPasswordAction,
  toggleUserActiveAction,
  syncGuardianAccessAction,
} from "../actions/access.actions";

export type AccessHealthStatus =
  | "OK"
  | "INACTIVE"
  | "EMAIL_MISMATCH"
  | "NO_USER"
  | "NO_PASSWORD";

export interface AccessRecordItem {
  key: string;
  kind: "GUARDIAN" | "STAFF";
  guardianId?: string;
  userId?: string;
  name: string;
  loginEmail: string;
  guardianEmail?: string;
  cpf?: string;
  phone?: string;
  role: "ADMIN" | "SECRETARY" | "TEACHER" | "GUARDIAN";
  isActive: boolean;
  hasPassword: boolean;
  status: AccessHealthStatus;
  students: string[];
}

interface AccessManagementDashboardProps {
  records: AccessRecordItem[];
  currentUserRole: "ADMIN" | "SECRETARY" | "TEACHER" | "GUARDIAN";
  currentUserId: string;
  isTiUser: boolean;
}

type FilterTab = "GUARDIANS" | "ISSUES" | "STAFF" | "ALL";

export function AccessManagementDashboard({
  records,
  currentUserRole,
  currentUserId,
  isTiUser,
}: AccessManagementDashboardProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<FilterTab>("GUARDIANS");

  // Reset password modal state
  const [resetTarget, setResetTarget] = useState<AccessRecordItem | null>(null);
  const [customPassword, setCustomPassword] = useState("");
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    tempPassword: string;
    userName: string;
    userEmail: string;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<"pwd" | "msg" | null>(null);

  // Row action loading state
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const stats = useMemo(() => {
    const guardians = records.filter((r) => r.kind === "GUARDIAN");
    const okCount = guardians.filter((r) => r.status === "OK").length;
    const issuesCount = records.filter((r) => r.status !== "OK").length;
    const staffCount = records.filter((r) => r.kind === "STAFF").length;
    return {
      totalGuardians: guardians.length,
      okCount,
      issuesCount,
      staffCount,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((rec) => {
      if (tab === "GUARDIANS" && rec.kind !== "GUARDIAN") return false;
      if (tab === "STAFF" && rec.kind !== "STAFF") return false;
      if (tab === "ISSUES" && rec.status === "OK") return false;

      if (!q) return true;
      const inName = rec.name.toLowerCase().includes(q);
      const inEmail = rec.loginEmail.toLowerCase().includes(q);
      const inGuardianEmail = rec.guardianEmail?.toLowerCase().includes(q) ?? false;
      const inCpf = rec.cpf?.replace(/\D/g, "").includes(q.replace(/\D/g, "")) ?? false;
      const inStudents = rec.students.some((s) => s.toLowerCase().includes(q));
      return inName || inEmail || inGuardianEmail || (q.replace(/\D/g, "").length > 0 && inCpf) || inStudents;
    });
  }, [records, tab, search]);

  function openResetModal(rec: AccessRecordItem) {
    setResetTarget(rec);
    setCustomPassword("");
    setResetError(null);
    setResetResult(null);
    setCopiedField(null);
  }

  async function handleConfirmReset(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget?.userId) return;

    setResetError(null);
    setIsResetting(true);
    try {
      const res = await resetUserPasswordAction({
        userId: resetTarget.userId,
        newPassword: customPassword.trim() || undefined,
      });

      if (!res.success) {
        setResetError(res.error);
        return;
      }

      setResetResult({
        tempPassword: res.tempPassword,
        userName: res.userName,
        userEmail: res.userEmail,
      });
      router.refresh();
    } catch {
      setResetError("Erro inesperado ao redefinir senha.");
    } finally {
      setIsResetting(false);
    }
  }

  async function handleToggleActive(rec: AccessRecordItem) {
    if (!rec.userId) return;
    setBannerMsg(null);
    setLoadingKey(rec.key);
    try {
      const res = await toggleUserActiveAction({
        userId: rec.userId,
        isActive: !rec.isActive,
      });
      if (!res.success) {
        setBannerMsg({ type: "err", text: res.error });
        return;
      }
      setBannerMsg({
        type: "ok",
        text: `Acesso de "${rec.name}" ${!rec.isActive ? "ativado" : "desativado"} com sucesso.`,
      });
      router.refresh();
    } finally {
      setLoadingKey(null);
    }
  }

  async function handleSyncGuardian(rec: AccessRecordItem) {
    if (!rec.guardianId) return;
    setBannerMsg(null);
    setLoadingKey(rec.key);
    try {
      const res = await syncGuardianAccessAction({ guardianId: rec.guardianId });
      if (!res.success) {
        setBannerMsg({ type: "err", text: res.error });
        return;
      }
      setBannerMsg({
        type: "ok",
        text: res.tempPassword
          ? `${res.message} Login: ${res.userEmail} | Senha temporária: ${res.tempPassword}`
          : `${res.message} (${res.userEmail})`,
      });
      router.refresh();
    } finally {
      setLoadingKey(null);
    }
  }

  function copyToClipboard(text: string, field: "pwd" | "msg") {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  }

  function renderStatusBadge(rec: AccessRecordItem) {
    switch (rec.status) {
      case "OK":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Acesso OK
          </span>
        );
      case "EMAIL_MISMATCH":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            E-mail Divergente
          </span>
        );
      case "INACTIVE":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">
            <XCircle className="h-3.5 w-3.5" />
            Desativado
          </span>
        );
      case "NO_PASSWORD":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            <AlertTriangle className="h-3.5 w-3.5" />
            Sem Senha Definida
          </span>
        );
      case "NO_USER":
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-800">
            <XCircle className="h-3.5 w-3.5" />
            Sem Conta de Login
          </span>
        );
    }
  }

  function renderRoleBadge(role: AccessRecordItem["role"]) {
    const styles: Record<AccessRecordItem["role"], string> = {
      ADMIN: "bg-purple-100 text-purple-800",
      SECRETARY: "bg-blue-100 text-blue-800",
      TEACHER: "bg-teal-100 text-teal-800",
      GUARDIAN: "bg-slate-100 text-slate-700",
    };
    const labels: Record<AccessRecordItem["role"], string> = {
      ADMIN: "Administrador",
      SECRETARY: "Secretaria",
      TEACHER: "Professor",
      GUARDIAN: "Responsável",
    };
    return (
      <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${styles[role]}`}>
        {labels[role]}
      </span>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pais / Responsáveis</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.totalGuardians}</p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-emerald-700">Acessos OK</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-900">{stats.okCount}</p>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-amber-800">Pendências / Bloqueios</span>
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-900">{stats.issuesCount}</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Equipe Interna</span>
            <Shield className="h-4 w-4 text-purple-500" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.staffCount}</p>
        </div>
      </div>

      {/* Info Notice */}
      <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-xs text-blue-900">
        Por segurança, as senhas ficam criptografadas no banco de dados e não podem ser exibidas em texto puro.
        Quando um pai esquecer a senha, clique em <strong>Redefinir Senha</strong> para gerar ou definir uma nova senha e copiar a mensagem pronta para enviar pelo WhatsApp.
      </div>

      {bannerMsg && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
            bannerMsg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <span>{bannerMsg.text}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="ml-4 text-xs font-semibold underline"
          >
            Fechar
          </button>
        </div>
      )}

      {/* Search & Filter Tabs */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: "GUARDIANS", label: "Responsáveis (Pais)" },
              { id: "ISSUES", label: `Com Pendência (${stats.issuesCount})` },
              { id: "STAFF", label: "Equipe / Admin" },
              { id: "ALL", label: "Todos" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === item.id
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, e-mail, CPF ou aluno..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Usuário / Responsável</th>
                <th className="px-4 py-3 font-semibold">Login (E-mail / CPF)</th>
                <th className="px-4 py-3 font-semibold">Perfil</th>
                <th className="px-4 py-3 font-semibold">Status do Acesso</th>
                <th className="px-4 py-3 text-right font-semibold">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                    Nenhum registro encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec) => {
                  const isBusy = loadingKey === rec.key;
                  const isAdminOrSecretary = rec.role === "ADMIN" || rec.role === "SECRETARY";
                  const canManageRecord = !isAdminOrSecretary || isTiUser;
                  const isSelf = rec.userId === currentUserId;

                  return (
                    <tr key={rec.key} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{rec.name}</p>
                        {rec.students.length > 0 && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            Aluno(s): {rec.students.join(", ")}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-slate-800">
                          {rec.loginEmail || "—"}
                        </p>
                        {rec.status === "EMAIL_MISMATCH" && rec.guardianEmail && (
                          <p className="text-[11px] text-amber-700">
                            Cadastro: {rec.guardianEmail}
                          </p>
                        )}
                        {rec.cpf && (
                          <p className="text-[11px] text-slate-500">CPF: {rec.cpf}</p>
                        )}
                      </td>
                      <td className="px-4 py-3">{renderRoleBadge(rec.role)}</td>
                      <td className="px-4 py-3">{renderStatusBadge(rec)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-2">
                          {rec.guardianId && rec.status !== "OK" && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSyncGuardian(rec)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                              Sincronizar
                            </button>
                          )}

                          {rec.userId && !canManageRecord && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-500">
                              <Shield className="h-3 w-3" />
                              Somente TI
                            </span>
                          )}

                          {rec.userId && canManageRecord && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openResetModal(rec)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-medium text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                              >
                                <KeyRound className="h-3.5 w-3.5" />
                                Redefinir Senha
                              </button>

                              {!isSelf && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleToggleActive(rec)}
                                  title={rec.isActive ? "Desativar acesso" : "Ativar acesso"}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                                    rec.isActive
                                      ? "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  }`}
                                >
                                  <Power className="h-3.5 w-3.5" />
                                  {rec.isActive ? "Desativar" : "Ativar"}
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Redefinir Senha</h3>
                <p className="text-xs text-slate-500">
                  {resetTarget.name} ({resetTarget.loginEmail})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {resetResult ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                    Senha redefinida com sucesso!
                  </p>
                  <p className="mt-2 text-sm text-emerald-950">
                    <strong>Login:</strong> {resetResult.userEmail}
                  </p>
                  <p className="mt-1 text-sm text-emerald-950">
                    <strong>Nova Senha:</strong>{" "}
                    <code className="rounded bg-white px-2 py-0.5 font-mono text-base font-bold text-slate-900">
                      {resetResult.tempPassword}
                    </code>
                  </p>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(resetResult.tempPassword, "pwd")}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {copiedField === "pwd" ? (
                      <Check className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedField === "pwd" ? "Senha Copiada!" : "Copiar Senha"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const msg = `Olá, ${resetResult.userName}! Seu acesso ao Portal do Responsável (edfinance.com.br) foi atualizado.\n\nLogin: ${resetResult.userEmail}\nNova Senha: ${resetResult.tempPassword}`;
                      copyToClipboard(msg, "msg");
                    }}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {copiedField === "msg" ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                    {copiedField === "msg" ? "Mensagem Copiada!" : "Copiar p/ WhatsApp"}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
                >
                  Concluir
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-4">
                {resetError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                    {resetError}
                  </div>
                )}

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700">
                    Nova Senha (deixe em branco para gerar automática)
                  </label>
                  <input
                    type="text"
                    value={customPassword}
                    onChange={(e) => setCustomPassword(e.target.value)}
                    placeholder="Ex: Call@2026 (ou deixe vazio)"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Mínimo de 6 caracteres. Se deixar vazio, o sistema gera uma senha temporária automática.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isResetting}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    {isResetting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <KeyRound className="h-4 w-4" />
                        Confirmar Nova Senha
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
