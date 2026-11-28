import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getSystemHealthAction } from "@/modules/admin/actions/health.actions";
import { SystemHealthDashboard } from "@/modules/admin/components/system-health-dashboard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Painel de TI & Diagnóstico do Sistema - Edu.Finance",
  description:
    "Monitoramento em tempo real do banco de dados PostgreSQL, parâmetros de produção, chaves de API e logs de auditoria.",
};

export default async function SystemHealthPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  // Apenas a equipe de TI possui acesso a este painel (contato@edugrad.com.br ou ti@edfinance.com.br)
  const isTiUser = session.user.email === "contato@edugrad.com.br" || session.user.email === "ti@edfinance.com.br";
  if (!isTiUser) {
    redirect("/dashboard");
  }

  const healthData = await getSystemHealthAction();

  return <SystemHealthDashboard initialData={healthData} />;
}
