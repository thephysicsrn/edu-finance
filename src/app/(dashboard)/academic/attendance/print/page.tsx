import { redirect } from "next/navigation";
import { db } from "@/db";
import { classes } from "@/db/schema";
import { asc } from "drizzle-orm";
import { auth } from "@/lib/auth";
import {
  PrintableAttendanceSheet,
  PrintableClassOption,
} from "@/modules/academic/components/printable-attendance-sheet";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Lista de Presença para Impressão (PDF) - Call Cursos Isolados",
};

export default async function PrintableAttendancePage({
  searchParams,
}: {
  searchParams?: Promise<{ classId?: string }>;
}) {
  const session = await auth();
  const user = session?.user;

  if (!user) {
    redirect("/login");
  }

  // Apenas Secretaria e Administração têm acesso à emissão da lista imprimível
  if (user.role !== "ADMIN" && user.role !== "SECRETARY") {
    if (user.role === "GUARDIAN") {
      redirect("/portal-do-responsavel");
    }
    redirect("/dashboard");
  }

  const params = await searchParams;
  const initialClassId = params?.classId;

  let formattedClasses: PrintableClassOption[] = [];

  try {
    const fetchedClasses = await db.query.classes.findMany({
      orderBy: [asc(classes.name)],
      with: {
        course: true,
        enrollments: {
          with: {
            student: true,
          },
        },
      },
    });

    formattedClasses = fetchedClasses.map((cls) => ({
      id: cls.id,
      name: cls.name,
      shift: cls.shift,
      room: cls.room,
      courseName: cls.course?.name || "Curso Preparatório",
      students: (cls.enrollments || [])
        .filter((en) => Boolean(en.student))
        .map((en) => ({
          enrollmentId: en.id,
          enrollmentNumber: en.enrollmentNumber,
          enrollmentStatus: en.status,
          studentId: en.student.id,
          fullName: en.student.fullName,
          cpf: en.student.cpf,
          phone: en.student.phone,
          classId: cls.id,
          className: cls.name,
        })),
    }));
  } catch (error) {
    console.warn("Error loading enrolled students for printable attendance sheet:", error);
  }

  return (
    <PrintableAttendanceSheet
      classes={formattedClasses}
      initialClassId={initialClassId}
      issuedByName={user.name || "Secretaria / Administração"}
    />
  );
}
