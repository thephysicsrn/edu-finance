/**
 * ==============================================================================
 * Asaas Payment Gateway Integration Service (API v3)
 * Documentação Oficial: https://docs.asaas.com/
 * ==============================================================================
 */

export interface AsaasCustomerInput {
  name: string;
  cpfCnpj: string;
  email?: string;
  phone?: string;
  mobilePhone?: string;
  address?: string;
  addressNumber?: string;
  complement?: string;
  province?: string;
  postalCode?: string;
  externalReference?: string;
}

export interface AsaasCustomerResponse {
  id: string; // Ex: "cus_000005832943"
  name: string;
  email: string;
  cpfCnpj: string;
  phone?: string;
  mobilePhone?: string;
}

export type AsaasBillingType = "BOLETO" | "PIX" | "CREDIT_CARD" | "UNDEFINED";
export type AsaasAccount = "CALL" | "PARTNER";

export interface AsaasCreditCardData {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  ccv: string;
}

export interface AsaasCreditCardHolderInfo {
  name: string;
  email: string;
  cpfCnpj: string;
  postalCode?: string;
  addressNumber?: string;
  addressComplement?: string;
  phone?: string;
  mobilePhone?: string;
}

export interface AsaasCreatePaymentInput {
  customerId: string;
  billingType: AsaasBillingType;
  value: number;
  dueDate: string; // YYYY-MM-DD
  description: string;
  externalReference: string; // ID da fatura no nosso banco de dados
  installmentCount?: number;
  installmentValue?: number;
  creditCard?: AsaasCreditCardData;
  creditCardHolderInfo?: AsaasCreditCardHolderInfo;
  postalService?: boolean;
  fine?: {
    value: number; // Multa percentual
  };
  interest?: {
    value: number; // Juros ao mês percentual
  };
  discount?: {
    value: number;
    dueDateLimitDays?: number;
    type?: "PERCENTAGE" | "FIXED";
  };
}

export interface AsaasCreateSubscriptionInput {
  customerId: string;
  billingType: "CREDIT_CARD" | "BOLETO" | "PIX";
  value: number;
  nextDueDate: string;
  cycle: "MONTHLY" | "WEEKLY" | "BIWEEKLY" | "QUARTERLY" | "SEMIANNUALLY" | "YEARLY";
  description?: string;
  externalReference?: string;
  maxPayments?: number;
  creditCard?: AsaasCreditCardData;
  creditCardHolderInfo?: AsaasCreditCardHolderInfo;
}

export interface AsaasSubscriptionResponse {
  id: string; // Ex: "sub_000000000001"
  customer: string;
  value: number;
  nextDueDate: string;
  cycle: string;
  description?: string;
  billingType: string;
  status: string; // ACTIVE, INACTIVE, etc.
  creditCard?: {
    creditCardNumber?: string;
    creditCardBrand?: string;
  };
}

export interface AsaasPaymentResponse {
  id: string; // Ex: "pay_000000000001"
  customer: string;
  value: number;
  netValue: number;
  billingType: AsaasBillingType;
  status: string; // PENDING, RECEIVED, CONFIRMED, OVERDUE, etc.
  dueDate: string;
  invoiceUrl: string; // Link direto do Asaas para o aluno/responsável pagar
  bankSlipUrl?: string; // Link do PDF do boleto
  invoiceNumber: string;
  externalReference?: string;
}

export interface AsaasPixQrCodeResponse {
  encodedImage: string; // Imagem em Base64
  payload: string; // Código Copia e Cola
  expirationDate: string;
}

export interface AsaasIdentificationFieldResponse {
  identificationField: string; // Linha digitável formatada
  nossoNumero: string;
  barCode: string; // Código de barras numérico
}

export class AsaasService {
  private static get baseUrl(): string {
    const env = process.env.ASAAS_ENVIRONMENT?.toLowerCase();
    if (env === "production" || env === "prod") {
      return "https://api.asaas.com/v3";
    }
    // Padrão: Sandbox de Homologação / Testes
    return "https://sandbox.asaas.com/api/v3";
  }

  public static getApiKey(account: AsaasAccount = "CALL"): string {
    if (account === "PARTNER") {
      return (
        process.env.ASAAS_PARTNER_API_KEY ||
        process.env.ASAAS_API_KEY ||
        ""
      );
    }
    return (
      process.env.ASAAS_CALL_API_KEY ||
      process.env.ASAAS_API_KEY ||
      ""
    );
  }

  public static isConfigured(account: AsaasAccount = "CALL"): boolean {
    const key = this.getApiKey(account);
    return Boolean(key && key.trim().length > 10);
  }

  /**
   * Helper privado para chamadas autenticadas na API v3 do Asaas
   */
  private static async request<T>(
    endpoint: string,
    options: RequestInit = {},
    account: AsaasAccount = "CALL"
  ): Promise<T> {
    if (!this.isConfigured(account)) {
      throw new Error(
        `Chave ${account === "PARTNER" ? "ASAAS_PARTNER_API_KEY" : "ASAAS_CALL_API_KEY"} não configurada no ambiente.`
      );
    }

    const url = `${this.baseUrl}${endpoint}`;
    const headers = {
      "Content-Type": "application/json",
      access_token: this.getApiKey(account),
      ...options.headers,
    };

    const response = await fetch(url, {
      ...options,
      headers,
    });

    const data = await response.json();

    if (!response.ok) {
      const errorMsg =
        data?.errors?.[0]?.description ||
        data?.message ||
        `Erro HTTP ${response.status} na API do Asaas`;
      throw new Error(`[Asaas API Error]: ${errorMsg}`);
    }

    return data as T;
  }

  /**
   * 1. Consulta ou Cadastra Cliente no Asaas por CPF/CNPJ
   */
  static async findOrCreateCustomer(
    input: AsaasCustomerInput,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasCustomerResponse> {
    const cleanCpf = input.cpfCnpj.replace(/\D/g, "");

    // Busca cliente existente por CPF
    try {
      const searchRes = await this.request<{ data: AsaasCustomerResponse[] }>(
        `/customers?cpfCnpj=${cleanCpf}`,
        {},
        account
      );

      if (searchRes.data && searchRes.data.length > 0) {
        return searchRes.data[0];
      }
    } catch (err) {
      console.warn("[Asaas] Erro ao buscar cliente por CPF, tentando criar novo:", err);
    }

    const cleanPostal = input.postalCode ? input.postalCode.replace(/\D/g, "") : "";
    const validPostal =
      cleanPostal.length === 8 &&
      cleanPostal !== "00000000" &&
      cleanPostal !== "59000000"
        ? cleanPostal
        : undefined;

    const baseCustomerPayload = {
      name: input.name,
      cpfCnpj: cleanCpf,
      email: input.email || undefined,
      phone: input.phone || undefined,
      mobilePhone: input.mobilePhone || input.phone || undefined,
      address: input.address || undefined,
      externalReference: input.externalReference || undefined,
      notificationDisabled: false, // Envia e-mail/SMS automático de cobrança
    };

    // Se não existir, cria novo cliente
    try {
      return await this.request<AsaasCustomerResponse>(
        "/customers",
        {
          method: "POST",
          body: JSON.stringify({
            ...baseCustomerPayload,
            postalCode: validPostal,
          }),
        },
        account
      );
    } catch (err: any) {
      const msg = String(err?.message || "").toLowerCase();
      // Caso o CEP digitado no endereço seja inválido na base dos Correios, cria o cliente sem CEP (opcional para Boleto/PIX)
      if (validPostal && (msg.includes("cep") || msg.includes("postalcode"))) {
        console.warn("[Asaas] CEP rejeitado ao criar cliente, criando cliente sem postalCode:", validPostal);
        return await this.request<AsaasCustomerResponse>(
          "/customers",
          {
            method: "POST",
            body: JSON.stringify(baseCustomerPayload),
          },
          account
        );
      }
      throw err;
    }
  }

  /**
   * 2. Cria Cobrança (Boleto + PIX ou Cartão Parcelado / À Vista)
   */
  static async createPayment(
    input: AsaasCreatePaymentInput,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasPaymentResponse> {
    const payload: any = {
      customer: input.customerId,
      billingType: input.billingType || "UNDEFINED",
      value: input.value,
      dueDate: input.dueDate,
      description: input.description,
      externalReference: input.externalReference,
      postalService: false,
      fine: input.fine || { value: 2.0 }, // 2% de multa padrão por atraso
      interest: input.interest || { value: 1.0 }, // 1% de juros ao mês
      discount: input.discount || undefined,
    };

    if (input.installmentCount && input.installmentCount > 1) {
      payload.installmentCount = input.installmentCount;
      if (input.installmentValue) {
        payload.installmentValue = input.installmentValue;
      }
    }

    if (input.creditCard) {
      payload.creditCard = input.creditCard;
    }
    if (
      (payload.billingType === "CREDIT_CARD" || Boolean(input.creditCard)) &&
      input.creditCardHolderInfo
    ) {
      payload.creditCardHolderInfo = input.creditCardHolderInfo;
    }

    return await this.request<AsaasPaymentResponse>(
      "/payments",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      account
    );
  }

  /**
   * 2.1. Cria Assinatura / Cobrança Recorrente Mensal no Cartão de Crédito
   */
  static async createSubscription(
    input: AsaasCreateSubscriptionInput,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasSubscriptionResponse> {
    const payload: any = {
      customer: input.customerId,
      billingType: input.billingType || "CREDIT_CARD",
      value: input.value,
      nextDueDate: input.nextDueDate,
      cycle: input.cycle || "MONTHLY",
      description: input.description,
      externalReference: input.externalReference,
      maxPayments: input.maxPayments,
    };

    if (input.creditCard) {
      payload.creditCard = input.creditCard;
    }
    if (
      (payload.billingType === "CREDIT_CARD" || Boolean(input.creditCard)) &&
      input.creditCardHolderInfo
    ) {
      payload.creditCardHolderInfo = input.creditCardHolderInfo;
    }

    return await this.request<AsaasSubscriptionResponse>(
      "/subscriptions",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      account
    );
  }

  /**
   * 3. Busca QR Code e Linha Copia e Cola do PIX para uma cobrança
   */
  static async getPixQrCode(
    paymentId: string,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasPixQrCodeResponse> {
    return await this.request<AsaasPixQrCodeResponse>(
      `/payments/${paymentId}/pixQrCode`,
      {},
      account
    );
  }

  /**
   * 4. Busca Código de Barras e Linha Digitável do Boleto
   */
  static async getIdentificationField(
    paymentId: string,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasIdentificationFieldResponse> {
    return await this.request<AsaasIdentificationFieldResponse>(
      `/payments/${paymentId}/identificationField`,
      {},
      account
    );
  }

  /**
   * 5. Cancela uma cobrança no Asaas
   */
  static async deletePayment(
    paymentId: string,
    account: AsaasAccount = "CALL"
  ): Promise<{ deleted: boolean; id: string }> {
    return await this.request<{ deleted: boolean; id: string }>(
      `/payments/${paymentId}`,
      { method: "DELETE" },
      account
    );
  }

  /**
   * 5.1. Cancela uma assinatura recorrente no Asaas
   */
  static async deleteSubscription(
    subscriptionId: string,
    account: AsaasAccount = "CALL"
  ): Promise<{ deleted: boolean; id: string }> {
    return await this.request<{ deleted: boolean; id: string }>(
      `/subscriptions/${subscriptionId}`,
      { method: "DELETE" },
      account
    );
  }

  /**
   * 6. Busca detalhes de uma cobrança no Asaas por ID (pay_...)
   */
  static async getPayment(
    paymentId: string,
    account: AsaasAccount = "CALL"
  ): Promise<AsaasPaymentResponse> {
    return await this.request<AsaasPaymentResponse>(`/payments/${paymentId}`, {}, account);
  }

  /**
   * 7. Consulta cobranças filtradas por externalReference ou status
   */
  static async listPayments(
    params: {
      customer?: string;
      externalReference?: string;
      status?: string;
      limit?: number;
    },
    account: AsaasAccount = "CALL"
  ): Promise<{ data: AsaasPaymentResponse[]; totalCount: number; hasMore: boolean }> {
    const query = new URLSearchParams();
    if (params.customer) query.set("customer", params.customer);
    if (params.externalReference) query.set("externalReference", params.externalReference);
    if (params.status) query.set("status", params.status);
    if (params.limit) query.set("limit", String(params.limit));

    const endpoint = `/payments?${query.toString()}`;
    return await this.request<{ data: AsaasPaymentResponse[]; totalCount: number; hasMore: boolean }>(
      endpoint,
      {},
      account
    );
  }

  /**
   * 8. Confirma recebimento presencial / externo (cartão presencial na maquininha, dinheiro, etc.) no Asaas
   * Altera a cobrança no Asaas para 'RECEIVED_IN_CASH' e cessa réguas de cobrança por e-mail/SMS
   */
  static async receiveInCash(
    paymentId: string,
    input: {
      paymentDate?: string;
      value: number;
      notifyCustomer?: boolean;
    },
    account: AsaasAccount = "CALL"
  ): Promise<AsaasPaymentResponse> {
    const todayStr = new Date().toISOString().split("T")[0];
    return await this.request<AsaasPaymentResponse>(
      `/payments/${paymentId}/receiveInCash`,
      {
        method: "POST",
        body: JSON.stringify({
          paymentDate: input.paymentDate || todayStr,
          value: input.value,
          notifyCustomer: input.notifyCustomer ?? false,
        }),
      },
      account
    );
  }

  /**
   * 9. Atualiza valor, vencimento e/ou desconto de uma cobrança existente no Asaas (PUT /v3/payments/{id})
   */
  static async updatePayment(
    paymentId: string,
    input: {
      billingType?: AsaasBillingType;
      value: number;
      dueDate: string;
      description?: string;
      fine?: { value: number };
      interest?: { value: number };
      discount?: {
        value: number;
        dueDateLimitDays: number;
        type: "PERCENTAGE" | "FIXED";
      };
    },
    account: AsaasAccount = "CALL"
  ): Promise<AsaasPaymentResponse> {
    const payload: Record<string, unknown> = {
      value: Number(input.value.toFixed(2)),
      dueDate: input.dueDate,
      fine: input.fine || { value: 2.0 },
      interest: input.interest || { value: 1.0 },
    };

    if (input.billingType) {
      payload.billingType = input.billingType;
    }
    if (input.description) {
      payload.description = input.description;
    }
    if (input.discount) {
      payload.discount = {
        value: Number(input.discount.value.toFixed(2)),
        dueDateLimitDays: input.discount.dueDateLimitDays,
        type: input.discount.type,
      };
    }

    return await this.request<AsaasPaymentResponse>(
      `/payments/${paymentId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
      account
    );
  }

  /**
   * 10. Atualiza valor, limite de parcelas e/ou desconto de uma assinatura recorrente no Asaas (PUT /v3/subscriptions/{id})
   */
  static async updateSubscription(
    subscriptionId: string,
    input: {
      value: number;
      nextDueDate?: string;
      description?: string;
      maxPayments?: number;
      updatePendingPayments?: boolean;
      discount?: {
        value: number;
        dueDateLimitDays: number;
        type: "PERCENTAGE" | "FIXED";
      };
    },
    account: AsaasAccount = "CALL"
  ): Promise<AsaasSubscriptionResponse> {
    const payload: Record<string, unknown> = {
      value: Number(input.value.toFixed(2)),
      updatePendingPayments: input.updatePendingPayments ?? true,
    };

    if (input.nextDueDate) {
      payload.nextDueDate = input.nextDueDate;
    }
    if (input.description) {
      payload.description = input.description;
    }
    if (typeof input.maxPayments === "number" && input.maxPayments >= 1) {
      payload.maxPayments = input.maxPayments;
    }
    if (input.discount) {
      payload.discount = {
        value: Number(input.discount.value.toFixed(2)),
        dueDateLimitDays: input.discount.dueDateLimitDays,
        type: input.discount.type,
      };
    }

    return await this.request<AsaasSubscriptionResponse>(
      `/subscriptions/${subscriptionId}`,
      {
        method: "PUT",
        body: JSON.stringify(payload),
      },
      account
    );
  }
}

