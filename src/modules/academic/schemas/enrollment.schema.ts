import { z } from "zod";

export const createEnrollmentSchema = z
  .object({
    isSelfResponsible: z.boolean().default(false).optional(),

    guardian: z.object({
      fullName: z.string().min(3, "Nome do responsável deve ter pelo menos 3 caracteres"),
      cpf: z
        .string()
        .transform((val) => val.replace(/\D/g, ""))
        .refine((val) => val.length === 11, "CPF do responsável deve conter 11 dígitos"),
      email: z.string().email("E-mail do responsável inválido"),
      phone: z.string().min(10, "Telefone do responsável deve ter DDD + número"),
      relationship: z.string().min(2, "Grau de parentesco é obrigatório (ex: Mãe, Pai, Tutor, Próprio Aluno)"),
      address: z.string().optional(),
    }),

    student: z.object({
      fullName: z.string().min(3, "Nome do aluno deve ter pelo menos 3 caracteres"),
      cpf: z
        .string()
        .transform((val) => val.replace(/\D/g, ""))
        .refine(
          (val) => val.length === 0 || val.length === 11,
          "CPF do aluno deve conter 11 dígitos ou ser deixado em branco"
        )
        .optional(),
      birthDate: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de nascimento inválida (use AAAA-MM-DD)"),
      email: z.string().email("E-mail do aluno inválido").optional().or(z.literal("")),
      phone: z.string().optional(),
      address: z.string().optional(),
    }),

    classId: z.string().uuid("Selecione uma turma válida").optional(),
    selectedClasses: z
      .array(
        z.object({
          classId: z.string().uuid("Selecione uma turma válida"),
          monthlyFee: z.coerce.number().min(0, "Mensalidade não pode ser negativa").optional(),
        })
      )
      .optional(),
    
    // Configuração de Faturamento e Gateway Asaas (Conta Call Principal vs Curso Parceiro)
    billingGatewayAccount: z.enum(["CALL", "PARTNER"]).default("CALL"),
    
    // Forma de Cobrança: Boleto/PIX, Cartão Parcelado, Cartão Recorrente ou Pagamento Externo (Transição)
    billingMethod: z
      .enum([
        "BOLETO_PIX",
        "CREDIT_CARD_INSTALLMENTS",
        "CREDIT_CARD_RECURRENT",
        "EXTERNAL_PAYMENT",
      ])
      .default("BOLETO_PIX"),
    externalPayment: z
      .object({
        method: z
          .enum(["CREDIT_CARD", "DEBIT_CARD", "PIX", "CASH", "BOLETO", "BANK_TRANSFER"])
          .default("PIX"),
        installments: z.coerce.number().int().min(1).max(24).default(1),
        paidAt: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, "Data do pagamento externo inválida (use AAAA-MM-DD)")
          .optional(),
        notes: z.string().max(300).optional(),
      })
      .optional(),
    creditCardInstallments: z.coerce.number().int().min(1).max(12).default(1).optional(),
    recurrentInstallments: z.coerce.number().int().min(1).max(24).optional(),
    creditCard: z
      .object({
        holderName: z.string().min(3, "Nome do titular do cartão é obrigatório"),
        number: z
          .string()
          .transform((v) => v.replace(/\D/g, ""))
          .refine((v) => v.length >= 13 && v.length <= 19, "Número de cartão deve ter entre 13 e 19 dígitos"),
        expiryMonth: z.string().min(1).max(2),
        expiryYear: z.string().min(2).max(4),
        ccv: z.string().min(3).max(4, "CVV deve ter 3 ou 4 dígitos"),
        postalCode: z.string().optional(),
      })
      .optional(),

    // Condições Comerciais, Mensalidade, Taxa de Matrícula e Material Didático
    monthlyTuitionFee: z.coerce.number().min(0, "Mensalidade do cursinho não pode ser negativa").optional(),
    enrollmentFee: z.coerce.number().min(0, "Taxa de matrícula não pode ser negativa").default(0),
    materialFee: z.coerce.number().min(0, "Taxa de material não pode ser negativa").default(0),
    materialInstallments: z.coerce.number().int().min(1, "Parcelamento mínimo é 1x").max(24, "Parcelamento máximo é 24x").default(1),
    materialPaymentMode: z.enum([
      "AT_SCHOOL_CASH",           // À vista pago diretamente no cursinho
      "INSTALLMENT_WITH_TUITION", // Diluído na mensalidade do curso (dividido em N vezes)
      "SEPARATE_AT_ENROLLMENT",   // À vista no ato da matrícula (boleto separado)
      "INSTALLMENT_SEPARATE",     // Parcelado em parcelas exclusivas de material
    ]).default("AT_SCHOOL_CASH"),
    unifyWithExistingInvoices: z.boolean().default(true).optional(),
    discountAmount: z.coerce.number().min(0, "Desconto não pode ser negativo").default(0).optional(),
    discountPercentage: z.coerce.number().min(0, "Desconto não pode ser negativo").max(100, "Desconto máximo é 100%").default(0),
    discountType: z.enum(["FIXED", "PERCENTAGE"]).default("FIXED").optional(),
    discountReason: z.string().optional(),

    dueDay: z.coerce.number().int().min(1, "Dia mínimo é 1").max(28, "Dia de vencimento deve ser até 28"),
    enrollmentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data da matrícula inválida (use AAAA-MM-DD)")
      .optional(),
    materialPaidAt: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data do recebimento do material inválida (use AAAA-MM-DD)")
      .optional(),
    firstInstallmentDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Data da 1ª parcela inválida (use AAAA-MM-DD)"),
    customScheduleEnabled: z.boolean().default(false).optional(),
    customInstallments: z
      .array(
        z.object({
          dueDate: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/, "Data de vencimento inválida (use AAAA-MM-DD)"),
          nominalAmount: z.coerce.number().min(0).optional(),
        })
      )
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.classId && (!data.selectedClasses || data.selectedClasses.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Selecione ao menos um curso ou turma para a matrícula.",
        path: ["classId"],
      });
    }

    if (data.billingMethod === "CREDIT_CARD_RECURRENT") {
      if (!data.creditCard || !data.creditCard.number || data.creditCard.number.length < 13) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Para pagamento recorrente, o número do cartão de crédito do responsável é obrigatório.",
          path: ["creditCard", "number"],
        });
      }
      if (!data.creditCard?.holderName || data.creditCard.holderName.trim().length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Informe o nome do titular exatamente como impresso no cartão.",
          path: ["creditCard", "holderName"],
        });
      }
      if (!data.creditCard?.expiryMonth || !data.creditCard?.expiryYear) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "A validade (mês e ano) do cartão é obrigatória.",
          path: ["creditCard", "expiryMonth"],
        });
      }
      if (!data.creditCard?.ccv || data.creditCard.ccv.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O código CVV de segurança do cartão é obrigatório.",
          path: ["creditCard", "ccv"],
        });
      }
    }

    if (data.isSelfResponsible) {
      if (!data.student.cpf || data.student.cpf.length !== 11) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O CPF do aluno é obrigatório quando ele for o próprio responsável financeiro.",
          path: ["student", "cpf"],
        });
      }
      if (!data.student.email) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O e-mail do aluno é obrigatório para envio de cobranças e faturas.",
          path: ["student", "email"],
        });
      }
      if (!data.student.phone || data.student.phone.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "O telefone/WhatsApp do aluno é obrigatório para notificações financeiras.",
          path: ["student", "phone"],
        });
      }
    }
  });

export type CreateEnrollmentInput = z.infer<typeof createEnrollmentSchema>;
