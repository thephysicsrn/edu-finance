import NextAuth, { type DefaultSession } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { db } from "@/db";
import { users, guardians } from "@/db/schema";
import { eq, ilike } from "drizzle-orm";
import bcrypt from "bcryptjs";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: "ADMIN" | "SECRETARY" | "TEACHER" | "GUARDIAN";
    } & DefaultSession["user"];
  }

  interface User {
    role: "ADMIN" | "SECRETARY" | "TEACHER" | "GUARDIAN";
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  secret: process.env.AUTH_SECRET || "f6c8d7e9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f6a7b8c9d0e1f2",
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  providers: [
    CredentialsProvider({
      name: "Credenciais de Acesso",
      credentials: {
        email: { label: "E-mail", type: "email" },
        password: { label: "Senha", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const rawLogin = String(credentials.email).trim().toLowerCase();
        const password = String(credentials.password).trim();

        // Suporte flexível a login por E-mail ou por CPF do Responsável
        try {
          let targetEmail = rawLogin;

          const cleanCpf = rawLogin.replace(/\D/g, "");
          if (cleanCpf.length === 11 && !rawLogin.includes("@")) {
            const guardian = await db.query.guardians.findFirst({
              where: eq(guardians.cpf, cleanCpf),
            });
            if (guardian?.email) {
              targetEmail = guardian.email.trim().toLowerCase();
            }
          }

          const user = await db.query.users.findFirst({
            where: ilike(users.email, targetEmail),
          });

          if (!user || !user.passwordHash || !user.isActive) {
            return null;
          }

          const isValid = await bcrypt.compare(password, user.passwordHash);
          if (!isValid) return null;

          return {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
          };
        } catch (error) {
          console.error("[Auth.js authorize error]:", error);
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.role = (user as any).role;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.name = (token.name as string) || session.user.name;
        session.user.email = (token.email as string) || session.user.email;
        session.user.role = token.role as "ADMIN" | "SECRETARY" | "TEACHER" | "GUARDIAN";
      }
      return session;
    },
  },
});

