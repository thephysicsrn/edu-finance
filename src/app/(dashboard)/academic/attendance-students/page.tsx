import { redirect } from "next/navigation";
import { eq, asc } from "drizzle-orm";
import { db } from "@/db";
import { classes } from "@/db/schema";
import { auth } from "@/lib/auth";
import {
  NonFinancialEnrollmentForm,
  type NonFinancialClassItem,
} from "@/modules/academic/components/non-financial-enrollment-form";

export const dynamic = "force-dynamic";

export default async function AttendanceStudentsPage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const role = (session.user as { role?: string }).role;
  if (role !== "ADMIN" && role !== "SECRETARY") {
    redirect("/dashboard");
  }

  const activeClasses = await db.query.classes.findMany({
    where: eq(classes.isActive, true),
    orderBy: [asc(classes.name)],
    with: {
      course: {
        columns: {
          id: true,
          name: true,
          basePrice: true,
        },
      },
      enrollments: {
        columns: {
          id: true,
          enrollmentNumber: true,
          status: true,
        },
        with: {
          student: {
            columns: {
              id: true,
              fullName: true,
              cpf: true,
              phone: true,
            },
          },
        },
      },
    },
  });

  const formattedClasses: NonFinancialClassItem[] = activeClasses.map((cls) => ({
    id: cls.id,
    name: cls.name,
    shift: cls.shift,
    room: cls.room,
    capacity: cls.capacity,
    course: {
      id: cls.course.id,
      name: cls.course.name,
      basePrice: String(cls.course.basePrice),
    },
    enrollments: cls.enrollments.map((enr) => ({
      id: enr.id,
      enrollmentNumber: enr.enrollmentNumber,
      status: enr.status,
      student: {
        id: enr.student.id,
        fullName: enr.student.fullName,
        cpf: enr.student.cpf,
        phone: enr.student.phone,
      },
    })),
  }));

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Cadastro para Chamada (Sem Financeiro)
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Cadastre alunos em turmas sem gestão financeira para emissão da lista de frequência e assinatura.
        </p>
      </div>

      <NonFinancialEnrollmentForm classes={formattedClasses} />
    </div>
  );
}
