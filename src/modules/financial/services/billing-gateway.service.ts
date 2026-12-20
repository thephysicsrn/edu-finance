import { db } from "@/db";
import { invoices, payments, enrollments } from "@/db/schema";
import { eq, and, sql, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { AsaasService, AsaasCreditCardData, AsaasCreditCardHolderInfo } from "./asaas.service";

export interface ChargeCustomerInfo {
  name: string;
  cpf: string;
  email?: string;
  phone?: string;
  address?: string;
  postalCode?: string;
}

export interface GeneratedChargeResult {
  gateway: "ASAAS" | "ASAAS_CALL" | "ASAAS_PARTNER" | "ASAAS_SIMULATED" | "ASAAS_CALL_SIMULATED" | "ASAAS_PARTNER_SIMULATED" | string;
  gatewayInvoiceId: string;
  gatewayPaymentUrl: string;
  pixCopiaECola: string;
  pixQrCodeUrl: string;
  barcode: string;
}

/**
 * Serviço de Orquestração com Gateways de Cobrança Bancária (Asaas oficial + Fallback)
 */
export class BillingGatewayService {
  /**
   * Extrai e valida CEP de 8 dígitos (tanto do campo dedicado quanto do texto do endereço)
   */
  private static resolvePostalCode(postalCode?: string, address?: string): string | undefined {
    const direct = (postalCode || "").replace(/\D/g, "");
    if (direct.length === 8 && direct !== "00000000" && direct !== "59000000") {
      return direct;
    }

    if (address) {
      const explicitCepMatch = address.match(/CEP[:\s-]*(\d{5})[-\s.]?(\d{3})/i);
      if (explicitCepMatch) {
        const extracted = `${explicitCepMatch[1]}${explicitCepMatch[2]}`;
        if (extracted !== "00000000" && extracted !== "59000000") {
          return extracted;
        }
      }

      const hyphenCepMatch = address.match(/\b(\d{5})-(\d{3})\b/);
      if (hyphenCepMatch) {
        const extracted = `${hyphenCepMatch[1]}${hyphenCepMatch[2]}`;
        if (extracted !== "00000000" && extracted !== "59000000") {
          return extracted;
        }
      }
    }

    return undefined;
  }

  /**
   * Gera uma cobrança oficial (PIX + Boleto) para uma fatura (taxa de matrícula ou mensalidade)
   */
  static async createCharge(
    invoice: {
      id: string;
      description: string;
      finalAmount: number;
      amount?: number;
      discountAmount?: number;
      dueDate: string;
      invoiceType: "ENROLLMENT_FEE" | "TUITION" | "MATERIAL" | "RENEGOTIATION";
      billingType?: "UNDEFINED" | "BOLETO" | "PIX" | "CREDIT_CARD";
      installmentCount?: number;
      creditCard?: AsaasCreditCardData;
      creditCardHolderInfo?: AsaasCreditCardHolderInfo;
    },
    customer: ChargeCustomerInfo,
    account: "CALL" | "PARTNER" = "CALL"
  ): Promise<GeneratedChargeResult & { isPaid?: boolean; status?: string }> {
    const cleanCpf = customer.cpf.replace(/\D/g, "");
    const todayStr = new Date().toISOString().split("T")[0];
    let sanitizedDueDate = invoice.dueDate;
    if (sanitizedDueDate < todayStr) {
      console.warn(
        `[BillingGateway] Data de vencimento informada (${sanitizedDueDate}) é retroativa. Ajustando para hoje (${todayStr}) para conformidade Asaas.`
      );
      sanitizedDueDate = todayStr;
    }

    // Suporte ao Desconto de Pontualidade (Até a Data de Vencimento)
    // Se houver desconto de pontualidade configurado (ex: nominal R$ 350, desconto R$ 100, até o vencimento R$ 250),
    // o Asaas recebe o valor integral R$ 350 + regra de desconto até o dia do vencimento (dueDateLimitDays = 0).
    const hasDiscount = Boolean(
      invoice.discountAmount &&
      invoice.discountAmount > 0 &&
      invoice.amount &&
      invoice.amount > invoice.finalAmount
    );

    const chargeValue = hasDiscount ? Number(invoice.amount!.toFixed(2)) : Number(invoice.finalAmount.toFixed(2));
    const asaasDiscount = hasDiscount
      ? {
          value: Number(invoice.discountAmount!.toFixed(2)),
          dueDateLimitDays: 0, // Desconto concedido até o dia do vencimento!
          type: "FIXED" as const,
        }
      : undefined;

    // 1. Caso haja chave de API configurada para o Asaas (Sandbox ou Produção)
    if (AsaasService.isConfigured(account)) {
      try {
        const resolvedPostalCode = this.resolvePostalCode(customer.postalCode, customer.address);
        const isCreditCardPayment =
          invoice.billingType === "CREDIT_CARD" || Boolean(invoice.creditCard);

        // 1.1 Localiza ou cadastra o pagador no Asaas
        const asaasCustomer = await AsaasService.findOrCreateCustomer({
          name: customer.name,
          cpfCnpj: cleanCpf,
          email: customer.email,
          mobilePhone: customer.phone,
          address: customer.address,
          postalCode: resolvedPostalCode,
          externalReference: customer.cpf,
        }, account);

        if (isCreditCardPayment && !invoice.creditCardHolderInfo && !resolvedPostalCode) {
          throw new Error(
            "Para pagamento no Cartão de Crédito, informe um CEP válido (ex: 59075-090) no Endereço Residencial do responsável."
          );
        }

        // 1.2 Emite a cobrança no Asaas (PIX + Boleto ou Cartão Parcelado)
        const payment = await AsaasService.createPayment({
          customerId: asaasCustomer.id,
          billingType: invoice.billingType || "UNDEFINED",
          value: chargeValue,
          dueDate: sanitizedDueDate,
          description: invoice.description,
          externalReference: invoice.id,
          installmentCount: invoice.installmentCount,
          creditCard: invoice.creditCard,
          creditCardHolderInfo: isCreditCardPayment
            ? invoice.creditCardHolderInfo || {
                name: invoice.creditCard?.holderName || customer.name,
                email: customer.email || "cobranca@escola.com.br",
                cpfCnpj: cleanCpf,
                postalCode: resolvedPostalCode!,
                addressNumber: "S/N",
                phone: customer.phone || "84999999999",
              }
            : undefined,
          fine: { value: 2.0 },
          interest: { value: 1.0 },
          discount: asaasDiscount,
        }, account);

        // 1.3 Busca os dados de QR Code PIX
        let pixCopiaECola = "";
        let pixQrCodeUrl = "";
        try {
          const pix = await AsaasService.getPixQrCode(payment.id, account);
          pixCopiaECola = pix.payload;
          pixQrCodeUrl = pix.encodedImage
            ? `data:image/png;base64,${pix.encodedImage}`
            : "";
        } catch (pixErr) {
          console.warn("[BillingGateway] Não foi possível obter PIX instantâneo do Asaas:", pixErr);
        }

        // 1.4 Busca linha digitável do boleto
        let barcode = "";
        try {
          const idField = await AsaasService.getIdentificationField(payment.id, account);
          barcode = idField.identificationField || idField.barCode;
        } catch (barErr) {
          console.warn("[BillingGateway] Não foi possível obter código de barras do Asaas:", barErr);
        }

        const gatewayTag = account === "PARTNER" ? "ASAAS_PARTNER" : "ASAAS_CALL";
        const isPaid = payment.status === "CONFIRMED" || payment.status === "RECEIVED";

        const result: GeneratedChargeResult & { isPaid?: boolean; status?: string } = {
          gateway: gatewayTag,
          gatewayInvoiceId: payment.id,
          gatewayPaymentUrl: payment.invoiceUrl || payment.bankSlipUrl || "",
          pixCopiaECola,
          pixQrCodeUrl,
          barcode,
          isPaid,
          status: payment.status,
        };

        // 1.5 Atualiza no banco de dados local com os metadados do Asaas
        await db
          .update(invoices)
          .set({
            gateway: gatewayTag,
            gatewayInvoiceId: result.gatewayInvoiceId,
            gatewayPaymentUrl: result.gatewayPaymentUrl,
            pixCopiaECola: result.pixCopiaECola,
            pixQrCodeUrl: result.pixQrCodeUrl,
            barcode: result.barcode,
            status: isPaid ? "PAID" : "PENDING",
            lastSyncedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, invoice.id));

        return result;
      } catch (err: any) {
        console.error("[BillingGateway] Erro ao comunicar com Asaas:", err);
        if (process.env.ASAAS_ENVIRONMENT === "production") {
          throw new Error(
            `Falha na sincronização oficial com Asaas: ${err?.message || "Não foi possível emitir a cobrança bancária."}`
          );
        }
      }
    }

    // 2. Gerador Nativo de Contingência / Desenvolvimento (BR Code EMVCo e Boleto FEBRABAN)
    // Permite testar PIX e boleto em desenvolvimento sem necessidade de credenciais de terceiros
    const txid = `CURSINHO${invoice.id.replace(/-/g, "").slice(0, 15).toUpperCase()}`;
    const amountStr = invoice.finalAmount.toFixed(2);

    // Payload padrão BR Code PIX (Banco Central do Brasil)
    const pixCopiaECola =
      `00020126580014br.gov.bcb.pix0136cursinho-pro-pix-key@escola.com.br520400005303986540${amountStr.length}${amountStr}5802BR5916CURSINHO PRO LTDA6009SAO PAULO62230519${txid}6304`;

    const pixQrCodeUrl = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(
      pixCopiaECola
    )}`;

    // Linha digitável no formato padrão FEBRABAN
    const barcode = `34191.79001 01043.510047 91020.150008 1 ${Math.floor(
      1000000000 + Math.random() * 9000000000
    )}`;

    const simGatewayTag = account === "PARTNER" ? "ASAAS_PARTNER_SIMULATED" : "ASAAS_SIMULATED";

    const result: GeneratedChargeResult = {
      gateway: simGatewayTag,
      gatewayInvoiceId: `${simGatewayTag}_${Date.now()}_${txid.slice(0, 8)}`,
      gatewayPaymentUrl: `https://faturas.cursinhopro.com.br/pay/${invoice.id}`,
      pixCopiaECola,
      pixQrCodeUrl,
      barcode,
    };

    await db
      .update(invoices)
      .set({
        gateway: simGatewayTag,
        gatewayInvoiceId: result.gatewayInvoiceId,
        gatewayPaymentUrl: result.gatewayPaymentUrl,
        pixCopiaECola: result.pixCopiaECola,
        pixQrCodeUrl: result.pixQrCodeUrl,
        barcode: result.barcode,
        lastSyncedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(invoices.id, invoice.id));

    return result;
  }

  /**
   * Cria uma assinatura / cobrança recorrente no Asaas (Débito mensal automático no cartão de crédito)
   */
  static async createSubscriptionCharge(
    subscription: {
      description: string;
      monthlyAmount: number;
      nextDueDate: string;
      maxPayments: number;
      externalReference?: string;
      creditCard?: AsaasCreditCardData;
      creditCardHolderInfo?: AsaasCreditCardHolderInfo;
    },
    customer: ChargeCustomerInfo,
    account: "CALL" | "PARTNER" = "CALL"
  ): Promise<{
    subscriptionId: string;
    gateway: string;
    status: string;
    cardLast4?: string;
    cardBrand?: string;
  }> {
    const cleanCpf = customer.cpf.replace(/\D/g, "");
    const gatewayTag = account === "PARTNER" ? "ASAAS_PARTNER" : "ASAAS_CALL";

    if (AsaasService.isConfigured(account)) {
      try {
        const resolvedPostalCode = this.resolvePostalCode(customer.postalCode, customer.address);

        const asaasCustomer = await AsaasService.findOrCreateCustomer(
          {
            name: customer.name,
            cpfCnpj: cleanCpf,
            email: customer.email,
            mobilePhone: customer.phone,
            address: customer.address,
            postalCode: resolvedPostalCode,
            externalReference: customer.cpf,
          },
          account
        );

        if (!subscription.creditCardHolderInfo && !resolvedPostalCode) {
          throw new Error(
            "Para assinatura recorrente no Cartão de Crédito, informe um CEP válido (ex: 59075-090) no Endereço Residencial do responsável."
          );
        }

        const todayStr = new Date().toISOString().split("T")[0];
        let sanitizedNextDueDate = subscription.nextDueDate;
        if (sanitizedNextDueDate < todayStr) {
          sanitizedNextDueDate = todayStr;
        }

        const sub = await AsaasService.createSubscription(
          {
            customerId: asaasCustomer.id,
            billingType: "CREDIT_CARD",
            value: subscription.monthlyAmount,
            nextDueDate: sanitizedNextDueDate,
            cycle: "MONTHLY",
            description: subscription.description,
            externalReference: subscription.externalReference,
            maxPayments: subscription.maxPayments,
            creditCard: subscription.creditCard,
            creditCardHolderInfo: subscription.creditCardHolderInfo || {
              name: subscription.creditCard?.holderName || customer.name,
              email: customer.email || "cobranca@escola.com.br",
              cpfCnpj: cleanCpf,
              postalCode: resolvedPostalCode!,
              addressNumber: "S/N",
              phone: customer.phone || "84999999999",
            },
          },
          account
        );

        return {
          subscriptionId: sub.id,
          gateway: gatewayTag,
          status: sub.status,
          cardLast4: sub.creditCard?.creditCardNumber,
          cardBrand: sub.creditCard?.creditCardBrand,
        };
      } catch (err: any) {
        console.warn("[BillingGateway] Falha ao criar assinatura no Asaas:", err);
        throw err;
      }
    }

    // Modo simulado / desenvolvimento
    return {
      subscriptionId: `sub_sim_${Date.now()}`,
      gateway: `${gatewayTag}_SIMULATED`,
      status: "ACTIVE",
      cardLast4: subscription.creditCard?.number
        ? subscription.creditCard.number.slice(-4)
        : "4242",
      cardBrand: "VISA",
    };
  }

  /**
   * Processa Webhooks de Notificação de Pagamento recebidos do Asaas
   * Acionado automaticamente quando o aluno/responsável paga o PIX ou Boleto
   */
  static async processWebhookNotification(payload: {
    event:
      | "PAYMENT_RECEIVED"
      | "PAYMENT_CONFIRMED"
      | "PAYMENT_OVERDUE"
      | "PAYMENT_DELETED"
      | "PAYMENT_REFUNDED";
    payment: {
      id: string;
      externalReference?: string; // ID da fatura no nosso banco
      value: number;
      netValue?: number;
      billingType: string; // PIX, BOLETO, CREDIT_CARD
      paymentDate?: string;
      clientPaymentDate?: string;
      transactionReceiptUrl?: string;
    };
  }) {
    const { event, payment: gwPayment } = payload;

    // Localiza a fatura vinculada (por externalReference ou gatewayInvoiceId)
    const invoice = await db.query.invoices.findFirst({
      where: gwPayment.externalReference
        ? eq(invoices.id, gwPayment.externalReference)
        : eq(invoices.gatewayInvoiceId, gwPayment.id),
      with: {
        enrollment: true,
      },
    });

    if (!invoice) {
      console.warn(`[Webhook Asaas] Fatura não localizada para ref: ${gwPayment.externalReference || gwPayment.id}`);
      return {
        success: false,
        message: `Fatura não encontrada para ${gwPayment.externalReference || gwPayment.id}`,
      };
    }

    // 1. Evento de Vencimento Ultrapassado
    if (event === "PAYMENT_OVERDUE") {
      if (invoice.status === "PENDING") {
        await db
          .update(invoices)
          .set({ status: "OVERDUE", updatedAt: new Date() })
          .where(eq(invoices.id, invoice.id));
      }
      return { success: true, message: `Fatura ${invoice.id} marcada como OVERDUE.` };
    }

    // 2. Evento de Cancelamento/Exclusão
    if (event === "PAYMENT_DELETED") {
      await db
        .update(invoices)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(eq(invoices.id, invoice.id));
      return { success: true, message: `Fatura ${invoice.id} cancelada no banco.` };
    }

    // 3. Evento de Pagamento Recebido ou Confirmado
    if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
      if (invoice.status === "PAID") {
        return { success: true, message: "Fatura já liquidada anteriormente." };
      }

      // Transação Atômica de Baixa
      await db.transaction(async (tx) => {
        // Registra o pagamento com os dados do Asaas
        await tx.insert(payments).values({
          invoiceId: invoice.id,
          amountPaid: invoice.finalAmount,
          penaltyAmount: "0.00",
          interestAmount: "0.00",
          discountGiven: "0.00",
          totalReceived: Number(gwPayment.value).toFixed(2),
          paymentMethod: (gwPayment.billingType as any) || "PIX",
          transactionReference: gwPayment.id,
          source: "GATEWAY_WEBHOOK",
          paidAt: gwPayment.clientPaymentDate
            ? new Date(gwPayment.clientPaymentDate)
            : new Date(),
        });

        // Atualiza o status da fatura para PAID
        await tx
          .update(invoices)
          .set({
            status: "PAID",
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, invoice.id));

        // SE FOR TAXA DE MATRÍCULA: Confirma a matrícula imediatamente!
        if (invoice.invoiceType === "ENROLLMENT_FEE") {
          await tx
            .update(enrollments)
            .set({
              isFeePaid: true,
              status: "ACTIVE",
              confirmedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(enrollments.id, invoice.enrollmentId));
        }
      });

      return {
        success: true,
        message: `Fatura ${invoice.id} (${invoice.invoiceType}) liquidada e sincronizada via Asaas Webhook com sucesso.`,
      };
    }

    return { success: true, ignored: true, message: `Evento ${event} não exigiu alteração de status.` };
  }

  /**
   * Sincroniza faturas pendentes com o Asaas (Reconciliação Ativa)
   * Varre faturas em aberto no banco local e consulta o status em tempo real no Asaas.
   */
  static async syncPendingInvoicesWithAsaas(): Promise<{
    checked: number;
    updated: number;
    details: Array<{ invoiceId: string; oldStatus: string; newStatus: string }>;
  }> {
    const details: Array<{ invoiceId: string; oldStatus: string; newStatus: string }> = [];

    const targetInvoices = await db.query.invoices.findMany({
      where: and(
        inArray(invoices.status, ["PENDING", "OVERDUE"]),
        sql`${invoices.gatewayInvoiceId} is not null`
      ),
    });

    if (targetInvoices.length === 0) {
      return { checked: 0, updated: 0, details: [] };
    }

    let updatedCount = 0;
    const BATCH_SIZE = 8;

    const syncSingleInvoice = async (
      inv: (typeof targetInvoices)[number]
    ): Promise<{ invoiceId: string; oldStatus: string; newStatus: string } | null> => {
      if (!inv.gatewayInvoiceId) return null;

      const account: "CALL" | "PARTNER" = inv.gateway?.includes("PARTNER") ? "PARTNER" : "CALL";

      if (AsaasService.isConfigured(account) && inv.gatewayInvoiceId.startsWith("pay_")) {
        try {
          const asaasPayment = await AsaasService.getPayment(inv.gatewayInvoiceId, account);
          if (!asaasPayment) return null;

          const asaasStatus = asaasPayment.status?.toUpperCase();

          // Liquidada no Asaas
          if (
            (asaasStatus === "RECEIVED" ||
              asaasStatus === "CONFIRMED" ||
              asaasStatus === "RECEIVED_IN_CASH") &&
            inv.status !== "PAID"
          ) {
            await db.transaction(async (tx) => {
              await tx.insert(payments).values({
                invoiceId: inv.id,
                amountPaid: inv.finalAmount,
                penaltyAmount: "0.00",
                interestAmount: "0.00",
                discountGiven: "0.00",
                totalReceived: Number(asaasPayment.value || inv.finalAmount).toFixed(2),
                paymentMethod: (asaasPayment.billingType as any) || "PIX",
                transactionReference: asaasPayment.id,
                source: "GATEWAY_WEBHOOK",
                paidAt: asaasPayment.dueDate ? new Date() : new Date(),
              });

              await tx
                .update(invoices)
                .set({
                  status: "PAID",
                  lastSyncedAt: new Date(),
                  updatedAt: new Date(),
                })
                .where(eq(invoices.id, inv.id));

              if (inv.invoiceType === "ENROLLMENT_FEE") {
                await tx
                  .update(enrollments)
                  .set({
                    isFeePaid: true,
                    status: "ACTIVE",
                    confirmedAt: new Date(),
                    updatedAt: new Date(),
                  })
                  .where(eq(enrollments.id, inv.enrollmentId));
              }
            });

            return { invoiceId: inv.id, oldStatus: inv.status, newStatus: "PAID" };
          }

          // Atrasada no Asaas
          if (asaasStatus === "OVERDUE" && inv.status === "PENDING") {
            await db
              .update(invoices)
              .set({
                status: "OVERDUE",
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(invoices.id, inv.id));

            return { invoiceId: inv.id, oldStatus: "PENDING", newStatus: "OVERDUE" };
          }

          // Cancelada/Estornada no Asaas
          if (
            (asaasStatus === "DELETED" || asaasStatus === "REFUNDED") &&
            inv.status !== "CANCELLED"
          ) {
            await db
              .update(invoices)
              .set({
                status: "CANCELLED",
                lastSyncedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(invoices.id, inv.id));

            return { invoiceId: inv.id, oldStatus: inv.status, newStatus: "CANCELLED" };
          }

          // Apenas atualiza carimbo de sincronização
          await db
            .update(invoices)
            .set({ lastSyncedAt: new Date() })
            .where(eq(invoices.id, inv.id));
        } catch (err) {
          console.warn(`[Sync Asaas] Falha ao verificar fatura ${inv.id}:`, err);
        }
      } else {
        // Em ambiente sandbox / contingência: sincroniza pelo vencimento
        const todayStr = new Date().toISOString().split("T")[0];
        if (inv.dueDate < todayStr && inv.status === "PENDING") {
          await db
            .update(invoices)
            .set({
              status: "OVERDUE",
              lastSyncedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(invoices.id, inv.id));

          return { invoiceId: inv.id, oldStatus: "PENDING", newStatus: "OVERDUE" };
        }
      }

      return null;
    };

    for (let i = 0; i < targetInvoices.length; i += BATCH_SIZE) {
      const batch = targetInvoices.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(batch.map((inv) => syncSingleInvoice(inv)));

      for (const res of results) {
        if (res.status === "fulfilled" && res.value) {
          details.push(res.value);
          updatedCount++;
        }
      }
    }

    try {
      revalidatePath("/financial/invoices");
      revalidatePath("/financial/defaulters");
      revalidatePath("/academic/students");
      revalidatePath("/portal-do-responsavel");
      revalidatePath("/dashboard");
    } catch (e) {
      // Ignora erro de revalidação fora de rota
    }

    return {
      checked: targetInvoices.length,
      updated: updatedCount,
      details,
    };
  }
}
