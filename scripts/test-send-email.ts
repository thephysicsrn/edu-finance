import * as dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import { EmailService } from "../src/modules/notifications/services/email.service";

async function main() {
  const targetEmail = process.argv[2] || "mateuszeca13@gmail.com";
  console.log(`\n📨 Iniciando teste de disparo de e-mail para: ${targetEmail}...`);

  const result = await EmailService.sendEnrollmentConfirmation({
    guardianName: "Mateus Zeca",
    guardianEmail: targetEmail,
    studentName: "Gabriel Zeca (Aluno Teste)",
    enrollmentNumber: "MAT-2026-TESTE-01",
    courseName: "Extensivo Medicina & Biológicas",
    className: "Turma Alfa - Medicina (Manhã)",
    tempPassword: "Aluno@2026!Teste",
    portalUrl: "/portal-do-responsavel",
    enrollmentFee: 250,
    monthlyFee: 1250,
    dueDay: 10,
  });

  console.log("\nResultado do disparo:", result);

  if (result.method === "RESEND_API") {
    console.log(`✅ SUCESSO! E-mail entregue na caixa de entrada de ${targetEmail} via Resend API (ID: ${result.messageId}).`);
  } else {
    console.log(`ℹ️ O e-mail foi gerado com o template HTML completo. Para chegar fisicamente na caixa de entrada do Gmail, configure a chave gratuita da Resend (RESEND_API_KEY).`);
  }
}

main().catch(console.error);
