import { db } from "@/db";
import { invoices, classes, enrollments, payments } from "@/db/schema";
import { sql, eq, and, gte, lte, ne, or, exists, SQL } from "drizzle-orm";
import { TrendingUp } from "lucide-react";
import {
  FinancialReportByClass,
  ClassFinancialDetail,
  ReceivableRecordItem,
} from "@/modules/financial/components/financial-report-by-class";

export const dynamic = "force-dynamic";

interface CashflowReportPageProps {
  searchParams?: Promise<{
    startDate?: string;
    endDate?: string;
  }>;
}

export default async function CashflowReportPage({ searchParams }: CashflowReportPageProps) {
  const params = await searchParams;
  const rawStart = params?.startDate?.trim() || "";
  const rawEnd = params?.endDate?.trim() || "";
  const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

  const startDate = isIsoDate(rawStart) ? rawStart : "";
  const endDate = isIsoDate(rawEnd) ? rawEnd : "";

  let classFinancials: ClassFinancialDetail[] = [];
  let receivableRecords: ReceivableRecordItem[] = [];

  try {
    const invoiceConditions: SQL[] = [ne(invoices.status, "CANCELLED")];

    if (startDate || endDate) {
      const dueDateConds: SQL[] = [];
      const paidDateConds: SQL[] = [eq(payments.invoiceId, invoices.id)];

      if (startDate) {
        dueDateConds.push(gte(invoices.dueDate, startDate));
        paidDateConds.push(
          sql`(${payments.paidAt} AT TIME ZONE 'America/Sao_Paulo')::date >= ${startDate}::date`
        );
      }
      if (endDate) {
        dueDateConds.push(lte(invoices.dueDate, endDate));
        paidDateConds.push(
          sql`(${payments.paidAt} AT TIME ZONE 'America/Sao_Paulo')::date <= ${endDate}::date`
        );
      }

      const dueRangeCond = dueDateConds.length === 2 ? and(...dueDateConds)! : dueDateConds[0];
      const paidRangeCond = exists(
        db.select({ one: sql`1` }).from(payments).where(and(...paidDateConds))
      );

      invoiceConditions.push(or(dueRangeCond, paidRangeCond)!);
    }

    const invoiceJoinCondition = and(
      eq(invoices.enrollmentId, enrollments.id),
      ...invoiceConditions
    );

    const toSaoPauloDateStr = (dt?: Date | string | null): string | null => {
      if (!dt) return null;
      const d = typeof dt === "string" ? new Date(dt) : dt;
      if (Number.isNaN(d.getTime())) return null;
      return new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(d);
    };

    const matchesPeriod = (dueDate: string, paidAt?: Date | string | null) => {
      if (!startDate && !endDate) return true;
      const dueOk =
        (!startDate || dueDate >= startDate) && (!endDate || dueDate <= endDate);
      if (dueOk) return true;
      const paidIso = toSaoPauloDateStr(paidAt);
      if (!paidIso) return false;
      return (!startDate || paidIso >= startDate) && (!endDate || paidIso <= endDate);
    };

    // 1. Agregação contábil por turma separando Mensalidades, Material e Origem (Plataforma vs Externo)
    const rawClassData = await db
      .select({
        classId: classes.id,
        className: classes.name,
        shift: classes.shift,
        totalExpected: sql<number>`coalesce(sum(${invoices.finalAmount}::numeric), 0)::float`,
        totalTuition: sql<number>`coalesce(sum(case when ${invoices.invoiceType} = 'TUITION' then coalesce(${invoices.tuitionAmount}::numeric, ${invoices.finalAmount}::numeric) else 0 end), 0)::float`,
        totalMaterial: sql<number>`coalesce(sum(case when ${invoices.invoiceType} = 'MATERIAL' then ${invoices.finalAmount}::numeric else coalesce(${invoices.materialAmount}::numeric, 0) end), 0)::float`,
        totalEnrollmentFee: sql<number>`coalesce(sum(case when ${invoices.invoiceType} = 'ENROLLMENT_FEE' then ${invoices.finalAmount}::numeric else 0 end), 0)::float`,
        totalPaid: sql<number>`coalesce(sum(case when ${invoices.status} = 'PAID' then ${invoices.finalAmount}::numeric else 0 end), 0)::float`,
        totalPaidExternal: sql<number>`coalesce(sum(case when ${invoices.status} = 'PAID' and ${invoices.gateway} = 'EXTERNAL_PAYMENT' then ${invoices.finalAmount}::numeric else 0 end), 0)::float`,
        totalPaidPlatform: sql<number>`coalesce(sum(case when ${invoices.status} = 'PAID' and ${invoices.gateway} != 'EXTERNAL_PAYMENT' then ${invoices.finalAmount}::numeric else 0 end), 0)::float`,
        totalOverdue: sql<number>`coalesce(sum(case when ${invoices.status} = 'OVERDUE' or (${invoices.status} = 'PENDING' and ${invoices.dueDate} < current_date) then ${invoices.finalAmount}::numeric else 0 end), 0)::float`,
        enrollmentCount: sql<number>`count(distinct case when ${enrollments.status} = 'ACTIVE' then ${enrollments.id} end)::int`,
      })
      .from(classes)
      .leftJoin(enrollments, eq(enrollments.classId, classes.id))
      .leftJoin(invoices, invoiceJoinCondition)
      .groupBy(classes.id, classes.name, classes.shift);

    // 2. Busca detalhada dos alunos matriculados e pagamentos vinculados em cada turma
    const classesWithStudents = await db.query.classes.findMany({
      with: {
        enrollments: {
          with: {
            student: {
              with: {
                guardian: true,
              },
            },
            invoices: {
              with: {
                payments: true,
              },
            },
          },
        },
      },
    });

    classFinancials = rawClassData.map((rc) => {
      const clsFull = classesWithStudents.find((c) => c.id === rc.classId);
      const studentsList = (clsFull?.enrollments || [])
        .filter((en) => en.status === "ACTIVE" || (en.invoices || []).some((i) => i.status !== "CANCELLED"))
        .map((en) => {
          const st = en.student;
          const stInvoices = (en.invoices || []).filter((inv) => {
            if (inv.status === "CANCELLED") return false;
            const latestPayment = inv.payments?.[0];
            return matchesPeriod(inv.dueDate, latestPayment?.paidAt);
          });

          for (const inv of stInvoices) {
            const latestPayment = inv.payments?.[0];
            const paidIso = toSaoPauloDateStr(latestPayment?.paidAt);
            receivableRecords.push({
              id: inv.id,
              classId: rc.classId,
              className: rc.className,
              studentName: st.fullName,
              guardianName: st.guardian?.fullName || "Responsável não informado",
              invoiceType: inv.invoiceType,
              installmentNumber: inv.installmentNumber,
              totalInstallments: inv.totalInstallments,
              dueDate: inv.dueDate,
              paidAt: paidIso,
              status: inv.status,
              gateway: inv.gateway,
              paymentMethod: latestPayment?.paymentMethod || null,
              cardInstallments: latestPayment?.cardInstallments || null,
              finalAmount: Number(inv.finalAmount || 0),
              notes: inv.notes || null,
            });
          }
          const paidInvoices = stInvoices.filter((i) => i.status === "PAID");
          const paidCount = paidInvoices.length;
          const pendingCount = stInvoices.filter(
            (i) => i.status === "PENDING" || i.status === "OVERDUE"
          ).length;

          const tuitionVal = stInvoices
            .filter((i) => i.invoiceType === "TUITION")
            .reduce((acc, curr) => acc + Number(curr.tuitionAmount || curr.finalAmount), 0);
          const materialVal = stInvoices.reduce(
            (acc, curr) =>
              acc + Number(curr.materialAmount || (curr.invoiceType === "MATERIAL" ? curr.finalAmount : 0)),
            0
          );
          const paidAmount = paidInvoices.reduce((acc, curr) => acc + Number(curr.finalAmount), 0);
          const pendingAmount = stInvoices
            .filter((i) => i.status === "PENDING" || i.status === "OVERDUE")
            .reduce((acc, curr) => acc + Number(curr.finalAmount), 0);

          const hasExternal = stInvoices.some((i) => i.gateway === "EXTERNAL_PAYMENT");
          const hasAsaas = stInvoices.some((i) => i.gateway?.startsWith("ASAAS"));
          const paymentOrigin =
            hasExternal && hasAsaas
              ? "Misto (Externo + Asaas)"
              : hasExternal
              ? "Pagamento Externo"
              : hasAsaas
              ? "Asaas (Boleto/PIX)"
              : stInvoices.some((i) => i.gateway === "SCHOOL_DESK")
              ? "Balcão Escola"
              : "Interno";

          return {
            studentName: st.fullName,
            guardianName: st.guardian?.fullName || "Responsável não informado",
            tuitionValue: tuitionVal,
            materialValue: materialVal,
            paidAmount,
            pendingAmount,
            paymentOrigin,
            invoicesCount: stInvoices.length,
            paidCount,
            pendingCount,
            status: en.status,
          };
        })
        .filter((s) => !(startDate || endDate) || s.invoicesCount > 0);

      const recoveryRate = rc.totalExpected > 0 ? Math.round((rc.totalPaid / rc.totalExpected) * 100) : 0;

      return {
        ...rc,
        recoveryRate,
        studentsList,
      };
    });

    receivableRecords.sort((a, b) => {
      const dateA = a.paidAt || a.dueDate;
      const dateB = b.paidAt || b.dueDate;
      return dateB.localeCompare(dateA);
    });
  } catch (error) {
    console.warn("Database not yet connected or seeded. Showing demo data.");
  }

  // Preenche dados demonstrativos ricos se a base estiver vazia
  if (classFinancials.length === 0) {
    classFinancials = [
      {
        classId: "1",
        className: "Turma Alfa - Medicina (Manhã)",
        shift: "MORNING",
        enrollmentCount: 38,
        totalTuition: 395000.0,
        totalMaterial: 19000.0,
        totalEnrollmentFee: 9500.0,
        totalExpected: 423500.0,
        totalPaid: 368000.0,
        totalOverdue: 21500.0,
        recoveryRate: 87,
        studentsList: [
          {
            studentName: "Lucas Silveira Santos",
            guardianName: "Mariana Alencar Silveira",
            tuitionValue: 11250.0,
            materialValue: 500.0,
            invoicesCount: 10,
            paidCount: 8,
            pendingCount: 2,
            status: "ACTIVE",
          },
          {
            studentName: "Gabriela Duarte Faria",
            guardianName: "Rodrigo Faria",
            tuitionValue: 12500.0,
            materialValue: 500.0,
            invoicesCount: 10,
            paidCount: 9,
            pendingCount: 1,
            status: "ACTIVE",
          },
        ],
      },
      {
        classId: "2",
        className: "Turma Beta - ITA/IME & Exatas (Tarde)",
        shift: "AFTERNOON",
        enrollmentCount: 28,
        totalTuition: 280000.0,
        totalMaterial: 14000.0,
        totalEnrollmentFee: 7000.0,
        totalExpected: 301000.0,
        totalPaid: 262000.0,
        totalOverdue: 14000.0,
        recoveryRate: 87,
        studentsList: [
          {
            studentName: "Beatriz Nogueira Ribeiro",
            guardianName: "Carlos Eduardo Ribeiro",
            tuitionValue: 11000.0,
            materialValue: 500.0,
            invoicesCount: 10,
            paidCount: 10,
            pendingCount: 0,
            status: "ACTIVE",
          },
        ],
      },
      {
        classId: "3",
        className: "Turma Gama - Redação Nota 1000 (Noite)",
        shift: "NIGHT",
        enrollmentCount: 42,
        totalTuition: 168000.0,
        totalMaterial: 8400.0,
        totalEnrollmentFee: 8400.0,
        totalExpected: 184800.0,
        totalPaid: 165000.0,
        totalOverdue: 9200.0,
        recoveryRate: 89,
        studentsList: [
          {
            studentName: "Lucas Silveira Santos (Multiturma)",
            guardianName: "Mariana Alencar Silveira",
            tuitionValue: 4500.0,
            materialValue: 200.0,
            invoicesCount: 10,
            paidCount: 8,
            pendingCount: 2,
            status: "ACTIVE",
          },
        ],
      },
    ];
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <TrendingUp className="h-6 w-6 text-indigo-600" />
          Relatório Financeiro Administrativo & Fechamento por Turma
        </h2>
        <p className="text-sm text-slate-500">
          Fechamento contábil discriminado por turma de alunos, separando receita de prestação de serviços (mensalidades) e material didático para conformidade fiscal.
        </p>
      </div>

      <FinancialReportByClass
        initialClasses={classFinancials}
        receivableRecords={receivableRecords}
        initialStartDate={startDate}
        initialEndDate={endDate}
      />
    </div>
  );
}
