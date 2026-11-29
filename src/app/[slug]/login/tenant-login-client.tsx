"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { TenantConfig } from "@/lib/tenants";
import { EduFinanceIcon } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Lock,
  Mail,
  ArrowRight,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Building2,
  Receipt,
  UserCheck,
  CheckCircle2,
  Users,
  MessageCircle,
} from "lucide-react";

interface TenantLoginClientProps {
  tenant: TenantConfig;
}

export function TenantLoginClient({ tenant }: TenantLoginClientProps) {
  const [loginMode, setLoginMode] = useState<"STAFF" | "GUARDIAN">("STAFF");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Detecta se a URL solicita o portal do pai diretamente (ex: /login?portal=responsavel)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (
        params.get("portal") === "responsavel" ||
        params.get("tab") === "pai" ||
        params.get("tipo") === "responsavel" ||
        params.get("tipo") === "pai"
      ) {
        setLoginMode("GUARDIAN");
      }
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (res?.error) {
        setError(
          loginMode === "GUARDIAN"
            ? "E-mail/CPF ou senha incorretos. Verifique os dados recebidos na confirmação da matrícula."
            : "Usuário ou senha incorretos para a equipe da instituição."
        );
      } else {
        // Redireciona de acordo com o papel retornado na sessão
        try {
          const sessionRes = await fetch("/api/auth/session");
          const sessionData = await sessionRes.json();
          if (sessionData?.user?.role === "GUARDIAN") {
            window.location.href = "/portal-do-responsavel";
            return;
          }
        } catch {
          // fallback
        }
        window.location.href = loginMode === "GUARDIAN" ? "/portal-do-responsavel" : "/dashboard";
      }
    } catch (err: any) {
      setError("Erro ao autenticar. Verifique sua conexão com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8 selection:bg-[#0052ff] selection:text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        {/* Logo Oficial do Cursinho */}
        <Link href={`/${tenant.slug}`} className="inline-flex flex-col items-center group">
          <div className="w-16 h-16 rounded-2xl bg-white border border-slate-200/90 p-2 shadow-sm flex items-center justify-center group-hover:scale-105 transition-transform">
            <img
              src={tenant.logoUrl}
              alt={tenant.name}
              className="w-full h-full object-contain"
            />
          </div>
          <h2 className="mt-4 text-2xl font-black text-[#07132c] tracking-tight">
            {tenant.name}
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            {loginMode === "GUARDIAN"
              ? "Portal da Família • Aluno & Responsável Legal"
              : "Área de Acesso Restrito da Instituição"}
          </p>
        </Link>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-white py-8 px-6 shadow-xl border border-slate-200/80 rounded-2xl sm:px-10">
          {/* Seletor de Perfil de Acesso: Equipe vs Aluno/Pai */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setLoginMode("STAFF");
                setError(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                loginMode === "STAFF"
                  ? "bg-white text-slate-800 shadow-sm border border-slate-200/60"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Building2 className="h-3.5 w-3.5 text-[#0052ff]" />
              <span>Equipe & Secretaria</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLoginMode("GUARDIAN");
                setError(null);
              }}
              className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                loginMode === "GUARDIAN"
                  ? "bg-white text-[#0052ff] shadow-sm border border-blue-200/60"
                  : "text-slate-500 hover:text-slate-700"
              }`}
            >
              <Users className="h-3.5 w-3.5 text-[#0052ff]" />
              <span>Sou Aluno / Pai</span>
            </button>
          </div>

          {/* Badge de Ambiente Conectado */}
          <div className="mb-5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-bold text-slate-700">
              {loginMode === "GUARDIAN" ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  <span>Portal do Responsável</span>
                </>
              ) : (
                <>
                  <Building2 className="h-4 w-4 text-[#0052ff]" />
                  <span>Unidade Conectada:</span>
                </>
              )}
            </span>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              {tenant.slug.toUpperCase()}
            </span>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            {loginMode === "GUARDIAN" ? (
              /* ================= MODO PAI / ALUNO ================= */
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    E-mail ou CPF do Responsável
                  </label>
                  <div className="relative">
                    <UserCheck className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="text"
                      required
                      placeholder="seu.email@exemplo.com ou CPF"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9 h-11 border-slate-200 focus:border-[#0052ff] rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Senha de Acesso
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode("STAFF");
                        setError(null);
                      }}
                      className="text-xs text-slate-500 hover:text-[#0052ff] font-medium"
                    >
                      Acesso da Secretaria
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9 h-11 border-slate-200 focus:border-[#0052ff] rounded-xl text-sm"
                    />
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    🔒 Senha enviada no e-mail de matrícula (ex:{" "}
                    <span className="font-mono font-bold text-slate-700">Pais@1234</span>).
                  </p>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#0052ff] hover:bg-[#0041cc] text-white font-bold rounded-xl shadow-md gap-2 text-xs uppercase tracking-wider mt-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Entrando no Portal...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>Acessar Portal do Responsável</span>
                    </>
                  )}
                </Button>

                {/* Ajuda WhatsApp */}
                <div className="pt-2 text-center">
                  <a
                    href={`https://wa.me/${tenant.whatsapp || "5584981220173"}?text=${encodeURIComponent(
                      "Olá! Preciso de orientações sobre o login do Portal do Responsável no Call Cursos."
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs text-emerald-600 hover:text-emerald-700 font-semibold"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>Dúvidas com seu acesso? Fale no WhatsApp</span>
                  </a>
                </div>
              </>
            ) : (
              /* ================= MODO EQUIPE / SECRETARIA ================= */
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    E-mail Institucional
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="email"
                      required
                      placeholder="usuario@instituicao.com.br"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9 h-11 border-slate-200 focus:border-[#0052ff] rounded-xl text-sm"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode("GUARDIAN");
                        setError(null);
                      }}
                      className="text-xs text-[#0052ff] hover:underline font-bold cursor-pointer"
                    >
                      Sou Aluno / Pai
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9 h-11 border-slate-200 focus:border-[#0052ff] rounded-xl text-sm"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#0052ff] hover:bg-[#0041cc] text-white font-bold rounded-xl shadow-md gap-2 text-xs uppercase tracking-wider mt-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Autenticando...</span>
                    </>
                  ) : (
                    <>
                      <span>Entrar no {tenant.name}</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </>
            )}
          </form>
        </div>

        {/* Rodapé Powered by Edu.Finance */}
        <div className="mt-8 text-center flex items-center justify-center gap-2 text-xs text-slate-500 font-medium">
          <EduFinanceIcon className="w-4 h-4" />
          <span>
            Plataforma de Gestão por <strong className="text-slate-700">Edu.Finance</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
