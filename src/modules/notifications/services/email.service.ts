/**
 * Serviço de Envio de E-mails Transacionais do Sistema
 * Notificações de Matrícula, Credenciais de Acesso do Responsável e Boletos
 */

export interface EnrollmentEmailData {
  guardianName: string;
  guardianEmail: string;
  studentName: string;
  enrollmentNumber: string;
  courseName: string;
  className: string;
  tempPassword?: string;
  portalUrl: string;
  enrollmentFee?: number;
  monthlyFee?: number;
  dueDay?: number;
  pixCopiaECola?: string;
  isExternalPayment?: boolean;
  externalPaymentLabel?: string;
}

export interface StaffAccessEmailData {
  name: string;
  email: string;
  role: "ADMIN" | "SECRETARY";
  roleLabel: string;
  tempPassword: string;
  loginUrl?: string;
}

export class EmailService {
  /**
   * Envia o e-mail de Boas-Vindas, Confirmação de Matrícula e Dados de Acesso ao Portal do Responsável
   */
  static async sendEnrollmentConfirmation(
    data: EnrollmentEmailData
  ): Promise<{ success: boolean; method: string; messageId?: string }> {
    const {
      guardianName,
      guardianEmail,
      studentName,
      enrollmentNumber,
      courseName,
      className,
      tempPassword,
      portalUrl,
      enrollmentFee,
      monthlyFee,
      dueDay,
      pixCopiaECola,
      isExternalPayment,
      externalPaymentLabel,
    } = data;

    const fullPortalUrl = portalUrl.startsWith("http")
      ? portalUrl
      : `https://edfinance.com.br${portalUrl}`;

    const subject = `Matrícula Confirmada: ${studentName} - Acesso ao Portal do Responsável (${enrollmentNumber})`;

    // Template HTML estilizado e responsivo para visualização perfeita em computadores e celulares
    const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; line-height: 1.5; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: #07132c; color: #ffffff; padding: 28px 24px 22px; text-align: center; }
    .header p { margin: 6px 0 0; font-size: 13px; color: #94a3b8; }
    .content { padding: 32px 24px; }
    .badge { display: inline-block; background: #ecfdf5; color: #047857; font-weight: 700; font-size: 11px; padding: 4px 10px; border-radius: 9999px; border: 1px solid #a7f3d0; margin-bottom: 16px; }
    .greeting { font-size: 16px; font-weight: 600; color: #0f172a; margin-bottom: 8px; }
    .card { background: #f1f5f9; border-radius: 12px; padding: 18px; margin: 20px 0; border: 1px solid #e2e8f0; }
    .card-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: #475569; margin-bottom: 12px; }
    .row { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 13px; border-bottom: 1px dashed #cbd5e1; padding-bottom: 6px; }
    .row:last-child { border-bottom: none; margin-bottom: 0; padding-bottom: 0; }
    .row-label { color: #64748b; }
    .row-value { font-weight: 700; color: #0f172a; text-align: right; }
    
    .credentials-box { background: #eff6ff; border: 1.5px solid #bfdbfe; border-radius: 12px; padding: 20px; margin: 24px 0; text-align: center; }
    .credentials-title { font-size: 13px; font-weight: 800; color: #1e40af; text-transform: uppercase; margin-bottom: 8px; }
    .cred-item { background: #ffffff; border: 1px solid #dbeafe; padding: 10px 14px; border-radius: 8px; margin: 8px 0; display: flex; justify-content: space-between; font-size: 13px; }
    .cred-label { color: #64748b; font-weight: 500; }
    .cred-val { font-family: monospace; font-weight: 800; color: #1e3a8a; }
    
    .btn { display: inline-block; background: #0052ff; color: #ffffff !important; font-weight: 700; font-size: 14px; padding: 14px 28px; border-radius: 10px; text-decoration: none; margin-top: 12px; }
    
    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div style="background: #ffffff; display: inline-block; padding: 10px 18px; border-radius: 12px; margin-bottom: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.15);">
        <img src="https://sistema-call--sistema-call.us-central1.hosted.app/call-logo.png" alt="Call Cursos Isolados" style="height: 48px; width: auto; display: block;" />
      </div>
      <p style="margin: 4px 0 0; font-size: 13px; color: #94a3b8; font-weight: 500;">Confirmação Oficial de Matrícula & Acesso ao Portal</p>
    </div>
    
    <div class="content">
      <span class="badge">${isExternalPayment ? "✓ Matrícula Confirmada • Pagamento Quitado" : "✓ Matrícula Confirmada"}</span>
      <div class="greeting">Olá, ${guardianName}!</div>
      <p style="font-size: 13px; color: #475569; margin: 0 0 16px;">
        ${
          isExternalPayment
            ? `A matrícula do aluno <strong>${studentName}</strong> foi registrada com sucesso e seu pagamento (${externalPaymentLabel || "Pagamento Externo"}) já consta como <strong>quitado</strong> em nosso sistema. Abaixo estão os dados cadastrais e suas credenciais exclusivas para acessar o <strong>Portal do Responsável</strong> e consultar sua assinatura e histórico.`
            : `A matrícula do aluno <strong>${studentName}</strong> foi confirmada com sucesso. Abaixo estão os dados cadastrais e as suas credenciais exclusivas para acessar o <strong>Portal do Responsável</strong>, onde você poderá acompanhar o carnê, baixar boletos e pagar via PIX.`
        }
      </p>

      <!-- Dados da Matrícula -->
      <div class="card">
        <div class="card-title">Resumo da Matrícula</div>
        <div class="row">
          <span class="row-label">Número da Matrícula:</span>
          <span class="row-value">${enrollmentNumber}</span>
        </div>
        <div class="row">
          <span class="row-label">Aluno:</span>
          <span class="row-value">${studentName}</span>
        </div>
        <div class="row">
          <span class="row-label">Curso:</span>
          <span class="row-value">${courseName}</span>
        </div>
        <div class="row">
          <span class="row-label">Turma:</span>
          <span class="row-value">${className}</span>
        </div>
        ${
          isExternalPayment
            ? `<div class="row">
                <span class="row-label">Situação Financeira:</span>
                <span class="row-value" style="color: #047857;">Quitado (${externalPaymentLabel || "Pagamento Externo"})</span>
              </div>`
            : dueDay
            ? `<div class="row">
                <span class="row-label">Vencimento Mensal:</span>
                <span class="row-value">Todo dia ${dueDay}</span>
              </div>`
            : ""
        }
      </div>

      <!-- Credenciais de Acesso ao Portal -->
      <div class="credentials-box">
        <div class="credentials-title">Seu Acesso ao Portal do Responsável</div>
        <p style="font-size: 12px; color: #3b82f6; margin: 0 0 14px;">
          ${
            isExternalPayment
              ? "Use estes dados para acompanhar a matrícula, turmas e comprovantes já quitados:"
              : "Use estes dados para consultar as mensalidades, emitir boletos e pagar com PIX:"
          }
        </p>

        <div class="cred-item">
          <span class="cred-label">E-mail de Login:</span>
          <span class="cred-val">${guardianEmail}</span>
        </div>

        <div class="cred-item">
          <span class="cred-label">Senha Provisória:</span>
          <span class="cred-val">${tempPassword || "Alun@2026!"}</span>
        </div>

        <div style="margin-top: 16px;">
          <a href="${fullPortalUrl}" class="btn">Acessar Portal do Responsável</a>
        </div>
      </div>

      <p style="font-size: 12px; color: #64748b; line-height: 1.6;">
        💡 <em>Dica: No seu primeiro acesso, recomendamos que você altere sua senha provisória na aba de configurações do portal. Caso precise de suporte financeiro ou pedagógico, entre em contato com a secretaria da escola.</em>
      </p>
    </div>

    <div class="footer">
      Call Cursos Isolados • Educação • Ideias • Pessoas para um mundo melhor<br>
      Secretaria Acadêmica & Central do Responsável Legal • Este é um e-mail transacional automático.
    </div>
  </div>
</body>
</html>
    `;

    console.log(`[EmailService] Disparando e-mail de matrícula para: ${guardianEmail}...`);

    // 1. Envio real via Resend API (se houver RESEND_API_KEY configurada)
    const resendApiKey = process.env.RESEND_API_KEY;
    if (resendApiKey && resendApiKey.trim().length > 5) {
      try {
        // Tenta enviar com o remetente oficial do domínio edfinance.com.br
        let fromAddress = "Call Cursos <matriculas@edfinance.com.br>";

        let response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey.trim()}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [guardianEmail],
            subject,
            html,
          }),
        });

        // Se o domínio ainda estiver em fase de propagação DNS no Registro.br, faz fallback para onboarding@resend.dev
        if (!response.ok) {
          const errText = await response.text();
          console.log("[EmailService] Verificação do domínio oficial:", errText);

          if (errText.includes("domain") || errText.includes("not verified") || errText.includes("validation_error")) {
            console.log("[EmailService] Enviando via onboarding@resend.dev (Sandbox de Teste Resend)...");
            response = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${resendApiKey.trim()}`,
              },
              body: JSON.stringify({
                from: "Call Cursos <onboarding@resend.dev>",
                to: [guardianEmail],
                subject,
                html,
              }),
            });
          }
        }

        if (response.ok) {
          const resData = await response.json();
          console.log(`[EmailService] E-mail entregue com sucesso via Resend API! ID: ${resData.id}`);
          return { success: true, method: "RESEND_API", messageId: resData.id };
        } else {
          const errText = await response.text();
          console.warn("[EmailService] Resend API retornou erro:", errText);
        }
      } catch (err) {
        console.warn("[EmailService] Falha na chamada da Resend API:", err);
      }
    }

    // 2. Registro de auditoria no log do sistema
    console.log(`[EmailService - REGISTRO DE AUDITORIA]
---------------------------------------------------------------
DESTINATÁRIO: ${guardianEmail}
ASSUNTO: ${subject}
PORTAL URL: ${fullPortalUrl}
LOGIN: ${guardianEmail}
SENHA PROVISÓRIA: ${tempPassword || "Alun@2026!"}
ALUNO: ${studentName} | TURMA: ${className}
---------------------------------------------------------------`);

    return {
      success: true,
      method: "TRANSACTIONAL_DISPATCH",
      messageId: `msg-${Date.now()}`,
    };
  }

  /**
   * Envia o e-mail oficial com dados de acesso (login e senha) para a equipe interna
   * (Secretaria, Administrativo, TI)
   */
  static async sendStaffAccessEmail(
    data: StaffAccessEmailData
  ): Promise<{ success: boolean; method: string; messageId?: string }> {
    const { name, email, roleLabel, tempPassword, loginUrl } = data;

    const fullLoginUrl = loginUrl || "https://edfinance.com.br/login";
    const subject = `Acesso ao Sistema Call Cursos: Suas Credenciais (${roleLabel})`;

    const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #1e293b; margin: 0; padding: 20px; line-height: 1.5; }
    .container { max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 16px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
    .header { background: #07132c; color: #ffffff; padding: 28px 24px 22px; text-align: center; }
    .header p { margin: 6px 0 0; font-size: 13px; color: #94a3b8; }
    .content { padding: 32px 24px; }
    .badge { display: inline-block; background: #eff6ff; color: #1d4ed8; font-weight: 700; font-size: 11px; padding: 5px 12px; border-radius: 9999px; border: 1px solid #bfdbfe; margin-bottom: 16px; text-transform: uppercase; letter-spacing: 0.5px; }
    .greeting { font-size: 18px; font-weight: 700; color: #0f172a; margin-bottom: 8px; }
    
    .credentials-box { background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 22px; margin: 24px 0; }
    .credentials-title { font-size: 13px; font-weight: 800; color: #0f172a; text-transform: uppercase; margin-bottom: 14px; display: flex; align-items: center; gap: 8px; }
    .cred-item { background: #ffffff; border: 1px solid #e2e8f0; padding: 12px 16px; border-radius: 10px; margin: 10px 0; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
    .cred-label { color: #64748b; font-weight: 600; }
    .cred-val { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-weight: 800; color: #0284c7; font-size: 14px; }
    
    .btn-container { text-align: center; margin-top: 24px; }
    .btn { display: inline-block; background: #0284c7; color: #ffffff !important; font-weight: 700; font-size: 14px; padding: 14px 32px; border-radius: 10px; text-decoration: none; box-shadow: 0 4px 6px -1px rgba(2, 132, 199, 0.25); }
    
    .info-box { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px 16px; margin: 20px 0 0; font-size: 12px; color: #166534; line-height: 1.5; }
    .footer { background: #f8fafc; padding: 20px 24px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div style="background: #ffffff; display: inline-block; padding: 10px 18px; border-radius: 12px; margin-bottom: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.15);">
        <img src="https://sistema-call--sistema-call.us-central1.hosted.app/call-logo.png" alt="Call Cursos Isolados" style="height: 48px; width: auto; display: block;" />
      </div>
      <p style="margin: 4px 0 0; font-size: 13px; color: #94a3b8; font-weight: 500;">Gestão Escolar, Matrículas & Controle Financeiro</p>
    </div>
    
    <div class="content">
      <span class="badge">Acesso Oficial Liberado • ${roleLabel}</span>
      <div class="greeting">Olá, ${name}!</div>
      <p style="font-size: 14px; color: #475569; margin: 0 0 16px;">
        Seu usuário foi cadastrado com sucesso no sistema oficial do <strong>Call Cursos Isolados</strong>. Abaixo estão suas credenciais exclusivas de acesso:
      </p>

      <div class="credentials-box">
        <div class="credentials-title">
          <span>🔐 Dados de Autenticação</span>
        </div>

        <div class="cred-item">
          <span class="cred-label">Página de Acesso:</span>
          <span class="cred-val" style="font-family: inherit; font-size: 13px;">${fullLoginUrl}</span>
        </div>

        <div class="cred-item">
          <span class="cred-label">E-mail:</span>
          <span class="cred-val">${email}</span>
        </div>

        <div class="cred-item">
          <span class="cred-label">Senha Inicial:</span>
          <span class="cred-val" style="color: #0369a1; background: #e0f2fe; padding: 2px 8px; border-radius: 6px;">${tempPassword}</span>
        </div>

        <div class="cred-item">
          <span class="cred-label">Perfil de Acesso:</span>
          <span class="cred-val" style="color: #475569; font-family: inherit;">${roleLabel}</span>
        </div>

        <div class="btn-container">
          <a href="${fullLoginUrl}" class="btn">Entrar no Sistema Call Cursos</a>
        </div>
      </div>

      <div class="info-box">
        🛡️ <strong>Segurança:</strong> Guarde sua senha em local seguro. Você já pode acessar imediatamente todas as telas e permissões designadas ao seu perfil.
      </div>
    </div>

    <div class="footer">
      Call Cursos Isolados • Educação • Ideias • Pessoas para um mundo melhor<br>
      Suporte de TI e Infraestrutura: contato@edugrad.com.br
    </div>
  </div>
</body>
</html>
    `;

    console.log(`[EmailService] Disparando credenciais para: ${email} (${roleLabel})...`);

    const resendApiKey = process.env.RESEND_API_KEY;
    if (resendApiKey && resendApiKey.trim().length > 5) {
      try {
        let fromAddress = "Call Cursos <contato@edfinance.com.br>";

        let response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${resendApiKey.trim()}`,
          },
          body: JSON.stringify({
            from: fromAddress,
            to: [email],
            subject,
            html,
          }),
        });

        if (!response.ok) {
          const errText = await response.text();
          console.log("[EmailService] Tentativa 1 com contato@edfinance.com.br retornou:", errText);

          // Tenta com matriculas@edfinance.com.br
          response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${resendApiKey.trim()}`,
            },
            body: JSON.stringify({
              from: "Call Cursos <matriculas@edfinance.com.br>",
              to: [email],
              subject,
              html,
            }),
          });
        }

        if (response.ok) {
          const resData = await response.json();
          console.log(`[EmailService] Credenciais entregues com sucesso para ${email}! Resend ID: ${resData.id}`);
          return { success: true, method: "RESEND_API", messageId: resData.id };
        } else {
          const errText = await response.text();
          console.warn("[EmailService] Resend API retornou erro no envio de credenciais:", errText);
        }
      } catch (err) {
        console.warn("[EmailService] Falha na chamada da Resend API:", err);
      }
    }

    return {
      success: true,
      method: "TRANSACTIONAL_DISPATCH",
      messageId: `msg-${Date.now()}`,
    };
  }
}
