"use client";

import { useState, useTransition } from "react";
import {
  SystemHealthData,
  runDatabasePingAction,
  getSystemHealthAction,
} from "../actions/health.actions";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Activity,
  Database,
  Server,
  ShieldCheck,
  RefreshCw,
  Terminal,
  Zap,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  Layers,
  Search,
  Cpu,
  Clock,
  Key,
} from "lucide-react";

interface SystemHealthDashboardProps {
  initialData: SystemHealthData;
}

export function SystemHealthDashboard({ initialData }: SystemHealthDashboardProps) {
  const [data, setData] = useState<SystemHealthData>(initialData);
  const [activeTab, setActiveTab] = useState<"database" | "parameters" | "logs">("database");
  const [logFilter, setLogFilter] = useState<string>("");
  const [logLevel, setLogLevel] = useState<string>("ALL");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [pingResult, setPingResult] = useState<{
    latencyMs: number;
    message: string;
    timestamp: string;
    success: boolean;
  } | null>(null);

  const [isRefreshing, startRefreshing] = useTransition();
  const [isPinging, startPinging] = useTransition();

  function handleRefresh() {
    startRefreshing(async () => {
      const updated = await getSystemHealthAction();
      setData(updated);
    });
  }

  function handlePingTest() {
    startPinging(async () => {
      const res = await runDatabasePingAction();
      setPingResult(res);
    });
  }

  function copyToClipboard(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  // Filtragem dos logs
  const filteredLogs = data.logs.filter((log) => {
    const matchesLevel = logLevel === "ALL" || log.level === logLevel;
    const matchesText =
      !logFilter ||
      log.message.toLowerCase().includes(logFilter.toLowerCase()) ||
      log.source.toLowerCase().includes(logFilter.toLowerCase()) ||
      (log.details && log.details.toLowerCase().includes(logFilter.toLowerCase()));
    return matchesLevel && matchesText;
  });

  return (
    <div className="space-y-6">
      {/* ============================================================== */}
      {/* 1. TOP HEADER EXECUTIVO COM STATUS GERAL                      */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-50 text-[#0052ff] rounded-xl border border-blue-100">
              <Server className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
                  Painel de TI & Infraestrutura
                </h1>
                <Badge
                  variant={data.status === "HEALTHY" ? "success" : "destructive"}
                  className="gap-1 font-bold px-2.5 py-0.5 text-[11px]"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  {data.status === "HEALTHY" ? "100% OPERACIONAL" : "ATENÇÃO"}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Monitoramento ao vivo do banco de dados PostgreSQL, variáveis de produção, rotinas Asaas e logs.
              </p>
            </div>
          </div>
        </div>

        {/* Botões de Ação Rápida */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handlePingTest}
            disabled={isPinging}
            className="border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold gap-1.5 h-10 px-4 cursor-pointer"
          >
            <Zap className={`h-3.5 w-3.5 text-amber-500 ${isPinging ? "animate-bounce" : ""}`} />
            <span>{isPinging ? "Testando Ping..." : "Testar Ping do Banco"}</span>
          </Button>

          <Button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="bg-[#0052ff] hover:bg-[#0041cc] text-white text-xs font-bold gap-1.5 h-10 px-4 shadow-sm cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            <span>{isRefreshing ? "Atualizando..." : "Atualizar Status"}</span>
          </Button>
        </div>
      </div>

      {/* Alerta de Feedback de Ping se executado */}
      {pingResult && (
        <div
          className={`p-4 rounded-xl border flex items-center justify-between transition-all ${
            pingResult.success
              ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
              : "bg-rose-50/70 border-rose-200 text-rose-800"
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold">
            {pingResult.success ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600" />
            )}
            <span>{pingResult.message}</span>
            <span className="text-slate-400 font-normal">
              (Executado às {new Date(pingResult.timestamp).toLocaleTimeString("pt-BR")})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPingResult(null)}
            className="text-xs hover:underline cursor-pointer"
          >
            Fechar
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. 4 CARDS DE MÉTRICAS PRINCIPAIS                             */}
      {/* ============================================================== */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: BANCO SUPABASE */}
        <Card className="border-slate-200 shadow-xs hover:border-blue-200 transition-colors">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Banco de Dados
              </span>
              <Database className="h-4 w-4 text-blue-600" />
            </div>
            <CardTitle className="text-xl font-black text-slate-900 mt-1">
              {data.database.connected ? "Conectado" : "Desconectado"}
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 truncate">
              {data.database.pooler.includes("Render") ? "Render PostgreSQL 24/7 (Porta 5432)" : data.database.pooler}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-xs">
            <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-2 mt-2">
              <span>Latência atual:</span>
              <span className="font-mono font-bold text-emerald-600">
                {data.database.latencyMs} ms
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Card 2: DOMÍNIO & SERVIDOR */}
        <Card className="border-slate-200 shadow-xs hover:border-blue-200 transition-colors">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Domínio Oficial
              </span>
              <Server className="h-4 w-4 text-indigo-600" />
            </div>
            <CardTitle className="text-xl font-black text-slate-900 mt-1 truncate">
              {data.environment.domain}
            </CardTitle>
            <CardDescription className="text-xs text-slate-600">
              Google Cloud ({data.environment.gcpRegion.split(" ")[0]})
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-xs">
            <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-2 mt-2">
              <span>Next.js Runtime:</span>
              <span className="font-mono font-semibold text-slate-800">
                v{data.environment.nextjsVersion}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: GATEWAY ASAAS */}
        <Card className="border-slate-200 shadow-xs hover:border-blue-200 transition-colors">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Gateway Asaas API
              </span>
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
            </div>
            <CardTitle className="text-xl font-black text-slate-900 mt-1">
              {data.environment.asaasConfigured ? "Produção" : "Sandbox"}
            </CardTitle>
            <CardDescription className="text-xs text-slate-600">
              Webhooks e PIX Atômico
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-xs">
            <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-2 mt-2">
              <span>Status da API:</span>
              <span className="font-bold text-emerald-600">
                ● Operante
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Card 4: AUDITORIA DE REGISTROS */}
        <Card className="border-slate-200 shadow-xs hover:border-blue-200 transition-colors">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Volume de Dados
              </span>
              <Layers className="h-4 w-4 text-purple-600" />
            </div>
            <CardTitle className="text-xl font-black text-slate-900 mt-1">
              {data.database.tables.students} Alunos
            </CardTitle>
            <CardDescription className="text-xs text-slate-600">
              {data.database.tables.enrollments} Matrículas ativas
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0 text-xs">
            <div className="flex items-center justify-between text-slate-600 border-t border-slate-100 pt-2 mt-2">
              <span>Faturas no Banco:</span>
              <span className="font-mono font-bold text-slate-800">
                {data.database.tables.invoices} emitidas
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ============================================================== */}
      {/* 3. NAVEGAÇÃO EM ABAS (BANCO DE DADOS, PARÂMETROS, LOGS)        */}
      {/* ============================================================== */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("database")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "database"
              ? "bg-[#07132c] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Database className="h-3.5 w-3.5" />
          <span>Banco de Dados ({data.database.pooler.includes("Render") ? "Render" : "PostgreSQL"})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("parameters")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "parameters"
              ? "bg-[#07132c] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Key className="h-3.5 w-3.5" />
          <span>Parâmetros & Variáveis de Ambiente</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("logs")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === "logs"
              ? "bg-[#07132c] text-white shadow-xs"
              : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          <span>Logs de Auditoria & Webhooks</span>
          <span className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.2 rounded-full font-mono">
            {data.logs.length}
          </span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* ABA 1: BANCO DE DADOS & METRICA DE TABELAS                     */}
      {/* ============================================================== */}
      {activeTab === "database" && (
        <div className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Database className="h-4 w-4 text-[#0052ff]" />
                Topologia e Conexão do Banco de Dados
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Configuração da conexão e integridade relacional no Render PostgreSQL (24/7 sem pausa).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-400 block font-semibold text-[10px] uppercase">
                    Host do Servidor
                  </span>
                  <span className="font-mono font-bold text-slate-800 text-xs mt-0.5 block truncate">
                    {data.database.host}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-400 block font-semibold text-[10px] uppercase">
                    Tipo de Gerenciador
                  </span>
                  <span className="font-bold text-slate-800 text-xs mt-0.5 block">
                    {data.database.pooler}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-slate-400 block font-semibold text-[10px] uppercase">
                    Versão do PostgreSQL
                  </span>
                  <span className="font-mono font-bold text-slate-800 text-xs mt-0.5 block truncate">
                    {data.database.pgVersion}
                  </span>
                </div>
              </div>

              {/* Contadores das Tabelas do Sistema */}
              <div className="pt-2">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
                  Censo de Registros nas Tabelas Relacionais
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-blue-50/50 border border-blue-100">
                    <span className="text-[10px] uppercase font-bold text-blue-600 block">
                      Alunos (students)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.students}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100">
                    <span className="text-[10px] uppercase font-bold text-indigo-600 block">
                      Matrículas (enrollments)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.enrollments}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-[10px] uppercase font-bold text-slate-600 block">
                      Turmas (classes)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.classes}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/50 border border-amber-100">
                    <span className="text-[10px] uppercase font-bold text-amber-700 block">
                      Faturas (invoices)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.invoices}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-100">
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">
                      Pagamentos (payments)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.payments}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <span className="text-[10px] uppercase font-bold text-slate-600 block">
                      Usuários (users)
                    </span>
                    <span className="text-xl font-black text-slate-900 mt-1 block">
                      {data.database.tables.users}
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ============================================================== */}
      {/* ABA 2: PARÂMETROS DO SITE & AMBIENTE                           */}
      {/* ============================================================== */}
      {activeTab === "parameters" && (
        <div className="space-y-6">
          <Card className="border-slate-200">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Key className="h-4 w-4 text-[#0052ff]" />
                Parâmetros Globais & Variáveis de Produção
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Validação de configuração segura (tokens e segredos são mascarados para proteção).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="divide-y divide-slate-100 text-xs">
                {/* Parâmetro 1: NEXTAUTH_URL */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">NEXTAUTH_URL / AUTH_URL</span>
                    <p className="text-slate-500 text-[11px]">URL canônica de redirecionamento e callbacks da aplicação</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="bg-slate-100 text-slate-800 px-2.5 py-1 rounded-md font-mono font-semibold">
                      {data.environment.appUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(data.environment.appUrl, "appUrl")}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                      title="Copiar URL"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {copiedKey === "appUrl" && <span className="text-[10px] text-emerald-600">Copiado!</span>}
                  </div>
                </div>

                {/* Parâmetro 2: AUTH_TRUST_HOST */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">AUTH_TRUST_HOST</span>
                    <p className="text-slate-500 text-[11px]">Permite múltiplos domínios e aliases oficiais (edfinance.com.br)</p>
                  </div>
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200 font-mono text-[11px]">
                    true (Ativo)
                  </Badge>
                </div>

                {/* Parâmetro 3: DATABASE_URL */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">DATABASE_URL</span>
                    <p className="text-slate-500 text-[11px]">String de conexão com o Supavisor Transaction Pooler</p>
                  </div>
                  <code className="bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md font-mono text-[11px]">
                    postgresql://postgres.awjs...:••••••••@aws-1-us-west-2...
                  </code>
                </div>

                {/* Parâmetro 4: ASAAS_ENVIRONMENT */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">ASAAS_ENVIRONMENT</span>
                    <p className="text-slate-500 text-[11px]">Ambiente do gateway bancário Asaas API v3</p>
                  </div>
                  <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200 font-mono text-[11px]">
                    {data.environment.asaasEnvironment.toUpperCase()}
                  </Badge>
                </div>

                {/* Parâmetro 5: WEBHOOK BILLING */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">ASAAS_WEBHOOK_ENDPOINT</span>
                    <p className="text-slate-500 text-[11px]">URL receptora de eventos para conciliação automática via PIX/Boleto</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="bg-slate-100 text-slate-800 px-2.5 py-1 rounded-md font-mono text-[11px]">
                      {data.environment.asaasWebhookUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(data.environment.asaasWebhookUrl, "webhook")}
                      className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
                      title="Copiar URL do Webhook"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {copiedKey === "webhook" && <span className="text-[10px] text-emerald-600">Copiado!</span>}
                  </div>
                </div>

                {/* Parâmetro 6: CRON BILLING SYNC */}
                <div className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-mono font-bold text-slate-900">CRON_BILLING_SYNC</span>
                    <p className="text-slate-500 text-[11px]">Rotina de sincronização de parcelas e conciliação em lote</p>
                  </div>
                  <code className="bg-slate-100 text-slate-800 px-2.5 py-1 rounded-md font-mono text-[11px]">
                    {data.environment.cronBillingSyncUrl}
                  </code>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ============================================================== */}
      {/* ABA 3: LOGS DO SERVIDOR & AUDITORIA                            */}
      {/* ============================================================== */}
      {activeTab === "logs" && (
        <Card className="border-slate-200">
          <CardHeader className="pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[#0052ff]" />
                  Console de Auditoria & Eventos do Sistema
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Eventos recentes registrados pelo banco de dados, autenticação, pagamentos e rotinas.
                </CardDescription>
              </div>

              {/* Filtros de Nível e Busca */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <Input
                    type="text"
                    placeholder="Filtrar eventos..."
                    value={logFilter}
                    onChange={(e) => setLogFilter(e.target.value)}
                    className="pl-8 h-9 text-xs w-48 border-slate-200"
                  />
                </div>

                <select
                  value={logLevel}
                  onChange={(e) => setLogLevel(e.target.value)}
                  className="h-9 px-3 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0052ff]"
                >
                  <option value="ALL">Todos os Níveis</option>
                  <option value="SUCCESS">Sucessos</option>
                  <option value="INFO">Informativos</option>
                  <option value="WARN">Alertas</option>
                  <option value="ERROR">Erros</option>
                </select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {filteredLogs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                Nenhum evento corresponde ao filtro selecionado.
              </div>
            ) : (
              <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                {filteredLogs.map((log) => {
                  const isSuccess = log.level === "SUCCESS";
                  const isError = log.level === "ERROR";
                  const isWarn = log.level === "WARN";

                  return (
                    <div
                      key={log.id}
                      className={`p-3 rounded-xl border text-xs transition-colors ${
                        isError
                          ? "bg-rose-50/70 border-rose-200"
                          : isWarn
                          ? "bg-amber-50/70 border-amber-200"
                          : isSuccess
                          ? "bg-emerald-50/30 border-emerald-100"
                          : "bg-slate-50/80 border-slate-200/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className={`font-mono text-[9px] uppercase font-bold px-1.5 py-0 ${
                              isError
                                ? "bg-rose-100 text-rose-800 border-rose-200"
                                : isWarn
                                ? "bg-amber-100 text-amber-800 border-amber-200"
                                : isSuccess
                                ? "bg-emerald-100 text-emerald-800 border-emerald-200"
                                : "bg-blue-100 text-blue-800 border-blue-200"
                            }`}
                          >
                            {log.level}
                          </Badge>
                          <span className="font-mono text-[10px] text-slate-400">
                            [{log.source}]
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {new Date(log.timestamp).toLocaleString("pt-BR")}
                        </span>
                      </div>

                      <p className="font-semibold text-slate-900 leading-tight">
                        {log.message}
                      </p>

                      {log.details && (
                        <p className="text-[11px] text-slate-500 font-mono mt-1 pt-1 border-t border-slate-200/40">
                          {log.details}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
