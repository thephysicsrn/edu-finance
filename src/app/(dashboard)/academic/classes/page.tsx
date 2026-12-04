import { db } from "@/db";
import { classes, courses, enrollments } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ClassesPageClient } from "@/modules/academic/components/classes-page-client";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ClassesPage() {
  const session = await auth();
  let classList: any[] = [];
  let courseList: any[] = [];

  try {
    const [fetchedClasses, fetchedCourses] = await Promise.all([
      db.query.classes.findMany({
        with: {
          course: true,
          enrollments: {
            where: eq(enrollments.status, "ACTIVE"),
          },
        },
      }),
      db.query.courses.findMany({
        where: eq(courses.isActive, true),
      }),
    ]);

    classList = fetchedClasses;
    courseList = fetchedCourses;
  } catch (error) {
    console.warn("Database error on classes page:", error);
  }

  const formattedCourses = courseList.map((c) => ({
    id: c.id,
    name: c.name,
    code: c.code || "",
    basePrice: String(c.basePrice || "0.00"),
  }));

  return (
    <ClassesPageClient
      initialClasses={classList}
      availableCourses={formattedCourses}
      userRole={session?.user?.role}
    />
  );
}
