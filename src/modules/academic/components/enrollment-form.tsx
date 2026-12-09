"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createEnrollmentAction } from "../actions/enrollment.actions";
import { recordPaymentAction } from "@/modules/financial/actions/payment.actions";
import { completePosPaymentAction } from "@/modules/financial/actions/pos.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import {
  UserCheck,
  AlertCircle,
  Loader2,
  CheckCircle2,
  QrCode,
  Copy,
  Check,
  CreditCard,
  Wifi,
  Smartphone,
  ShieldCheck,
  Printer,
  FileText,
  KeyRound,
  BookOpen,
  Mail,
  Plus,
  Trash2,
  Sparkles,
  Calendar,
  SlidersHorizontal,
  RefreshCw,
} from "lucide-react";
import { EnrollmentReceipt, EnrollmentReceiptData } from "./enrollment-receipt";
import {
  GuardianAccessSheet,
  GuardianAccessSheetData,
} from "./guardian-access-sheet";

interface ClassOption {
  id: string;
  name: string;
  shift: string;
  capacity: number;
  course: {
    name: string;
    durationMonths: number;
    basePrice: string;
  };
}

interface EnrollmentFormProps {
  availableClasses: ClassOption[];
}

export function EnrollmentForm({ availableClasses }: EnrollmentFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const submittingRef = useRef(false);
  const [isPending, setIsPending] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [simulatingPayment, setSimulatingPayment] = useState(false);

  // Modal de Comprovante de Matrícula
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [createdReceiptData, setCreatedReceiptData] = useState<EnrollmentReceiptData | null>(null);

  // Modal da Folha de Acesso e Login do Responsável
  const [showGuardianAccessModal, setShowGuardianAccessModal] = useState(false);
  const [createdGuardianAccessData, setCreatedGuardianAccessData] = useState<GuardianAccessSheetData | null>(null);

  // Modal pós-matrícula com dados do PIX e Maquininha
  const [createdEnrollmentId, setCreatedEnrollmentId] = useState<string | null>(null);
  const [feeChargeModal, setFeeChargeModal] = useState<{
    enrollmentId?: string;
    invoiceId: string;
    amount: number;
    pixCopiaECola: string;
    pixQrCodeUrl: string;
    barcode: string;
    enrollmentNumber: string;
    isPaid?: boolean;
  } | null>(null);

  // Aba ativa no modal pós-matrícula: 'PIX' ou 'POS'
  const [paymentTab, setPaymentTab] = useState<"PIX" | "POS">("PIX");
  const [posStep, setPosStep] = useState<"CONFIG" | "WAITING" | "APPROVED">("CONFIG");
  const [posType, setPosType] = useState<"credit_card" | "debit_card">("credit_card");
  const [posInstallments, setPosInstallments] = useState(1);
  const [posResult, setPosResult] = useState<{ cardBrand: string; nsu: string } | null>(null);

  // Estado do formulário - Suporte a múltiplos cursos / turmas
  const [selectedClassesList, setSelectedClassesList] = useState<
    { classId: string; monthlyFee: number }[]
  >([
    {
      classId: availableClasses[0]?.id || "",
      monthlyFee: availableClasses[0]?.course ? Number(availableClasses[0].course.basePrice) : 0,
    },
  ]);
  // Conta Asaas para Faturamento: CALL (Conta Principal) ou PARTNER (Conta Parceira)
  const [billingGatewayAccount, setBillingGatewayAccount] = useState<"CALL" | "PARTNER">("CALL");
  
  // Forma de Cobrança: Carnê Boleto/PIX, Cartão Parcelado, Cartão Recorrente ou Pagamento Externo (Transição)
  const [billingMethod, setBillingMethod] = useState<
    "BOLETO_PIX" | "CREDIT_CARD_INSTALLMENTS" | "CREDIT_CARD_RECURRENT" | "EXTERNAL_PAYMENT"
  >("BOLETO_PIX");
  const [externalPaymentMethod, setExternalPaymentMethod] = useState<
    "CREDIT_CARD" | "DEBIT_CARD" | "PIX" | "CASH" | "BOLETO" | "BANK_TRANSFER"
  >("CREDIT_CARD");
  const [externalPaymentInstallments, setExternalPaymentInstallments] = useState<number>(1);
  const [externalPaymentPaidAt, setExternalPaymentPaidAt] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  });
  const [externalPaymentPaidAtCustom, setExternalPaymentPaidAtCustom] = useState<boolean>(false);
  const [externalPaymentNotes, setExternalPaymentNotes] = useState<string>("");
  const [creditCardInstallments, setCreditCardInstallments] = useState<number>(1);
  const [recurrentInstallments, setRecurrentInstallments] = useState<number>(
    availableClasses[0]?.course?.durationMonths || 10
  );
  const [creditCard, setCreditCard] = useState({
    holderName: "",
    number: "",
    expiryMonth: "12",
    expiryYear: "2028",
    ccv: "",
    postalCode: "",
  });

  const [enrollmentFee, setEnrollmentFee] = useState<number>(0);
  const [materialFee, setMaterialFee] = useState<number>(0);
  const [isMaterialDiluted, setIsMaterialDiluted] = useState<boolean>(false);
  const [materialInstallments, setMaterialInstallments] = useState<number>(
    availableClasses[0]?.course?.durationMonths || 10
  );
  const materialPaymentMode = isMaterialDiluted
    ? ("INSTALLMENT_WITH_TUITION" as const)
    : ("AT_SCHOOL_CASH" as const);
  const [unifyWithExistingInvoices, setUnifyWithExistingInvoices] = useState<boolean>(true);
  // Estados para Desconto de Pontualidade (Até a Data de Vencimento)
  const [discountMode, setDiscountMode] = useState<"UNTIL_DUE_VALUE" | "DISCOUNT_AMOUNT" | "PERCENTAGE">("UNTIL_DUE_VALUE");
  const [priceUntilDueInput, setPriceUntilDueInput] = useState<string>("");
  const [discountAmountVal, setDiscountAmountVal] = useState<number>(0);
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [dueDay, setDueDay] = useState<number>(10);
  const [enrollmentDate, setEnrollmentDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  });
  const [materialPaidAt, setMaterialPaidAt] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
  });
  const [materialPaidAtCustom, setMaterialPaidAtCustom] = useState<boolean>(false);
  const [firstDate, setFirstDate] = useState<string>(() => {
    const now = new Date();
    // Se hoje já passou do dia 10, sugere por padrão o próximo ciclo de vencimento
    const targetMonth = now.getDate() > 10 ? now.getMonth() + 1 : now.getMonth();
    const d = new Date(now.getFullYear(), targetMonth, 10);
    return d.toISOString().split("T")[0];
  });

  // Personalização avançada do cronograma de cobranças (mês inicial, final e datas individuais)
  const [customScheduleEnabled, setCustomScheduleEnabled] = useState<boolean>(false);
  const [customStartMonth, setCustomStartMonth] = useState<string>(() =>
    firstDate.slice(0, 7)
  );
  const [customEndMonth, setCustomEndMonth] = useState<string>(() => {
    const [y, m] = firstDate.slice(0, 7).split("-").map(Number);
    const defaultMonths = Math.max(1, availableClasses[0]?.course?.durationMonths || 10);
    const d = new Date(y, m - 1 + (defaultMonths - 1), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [customFirstExactDate, setCustomFirstExactDate] = useState<string>("");
  const [customInstallments, setCustomInstallments] = useState<
    Array<{ dueDate: string; nominalAmount: number }>
  >([]);

  const [student, setStudent] = useState({
    fullName: "",
    cpf: "",
    birthDate: "2008-01-01",
    email: "",
    phone: "",
    address: "",
  });

  // Aluno maior de 18 anos como o próprio responsável financeiro
  const [isSelfResponsible, setIsSelfResponsible] = useState<boolean>(false);

  const [guardian, setGuardian] = useState({
    fullName: "",
    cpf: "",
    email: "",
    phone: "",
    relationship: "Mãe",
    address: "",
  });

  // Cálculo da idade a partir da data de nascimento
  function calculateAge(birthDateString: string): number {
    if (!birthDateString) return 0;
    const parts = birthDateString.split("-");
    if (parts.length !== 3) return 0;
    const birthDate = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  }

  const studentAge = calculateAge(student.birthDate);
  const isAdult = studentAge >= 18;

  // Atualização dos dados do aluno com sincronização opcional para o responsável
  function handleStudentChange(field: keyof typeof student, value: string) {
    setStudent((prev) => {
      const updated = { ...prev, [field]: value };
      if (isSelfResponsible) {
        setGuardian((g) => ({
          ...g,
          fullName: field === "fullName" ? value : updated.fullName,
          cpf: field === "cpf" ? value : updated.cpf,
          email: field === "email" ? value : updated.email,
          phone: field === "phone" ? value : updated.phone,
          address: field === "address" ? value : updated.address,
          relationship: "Próprio Aluno",
        }));
      }
      return updated;
    });
  }

  // Alterna se o aluno maior de 18 anos é o responsável
  function toggleSelfResponsible(checked: boolean) {
    setIsSelfResponsible(checked);
    if (checked) {
      setGuardian({
        fullName: student.fullName,
        cpf: student.cpf,
        email: student.email,
        phone: student.phone,
        relationship: "Próprio Aluno",
        address: student.address,
      });
    } else {
      setGuardian((prev) => ({
        ...prev,
        relationship: prev.relationship === "Próprio Aluno" ? "Mãe" : prev.relationship,
      }));
    }
  }

  // Atualização da data de nascimento com verificação de maioridade
  function handleBirthDateChange(newBirthDate: string) {
    const age = calculateAge(newBirthDate);
    const adult = age >= 18;
    setStudent((prev) => ({ ...prev, birthDate: newBirthDate }));
    if (!adult && isSelfResponsible) {
      toggleSelfResponsible(false);
    }
  }

  function handleAddClass() {
    const existingIds = new Set(selectedClassesList.map((c) => c.classId));
    const nextAvailable = availableClasses.find((c) => !existingIds.has(c.id)) || availableClasses[0];
    if (!nextAvailable) return;
    setSelectedClassesList((prev) => [
      ...prev,
      {
        classId: nextAvailable.id,
        monthlyFee: Number(nextAvailable.course.basePrice || 0),
      },
    ]);
  }

  function handleRemoveClass(index: number) {
    if (selectedClassesList.length <= 1) return;
    setSelectedClassesList((prev) => prev.filter((_, idx) => idx !== index));
  }

  function handleClassRowChange(index: number, newClassId: string) {
    const cls = availableClasses.find((c) => c.id === newClassId);
    setSelectedClassesList((prev) => {
      const next = [...prev];
      next[index] = {
        classId: newClassId,
        monthlyFee: cls?.course ? Number(cls.course.basePrice) : next[index].monthlyFee,
      };
      return next;
    });
  }

  function handleClassRowFeeChange(index: number, newFee: number) {
    setSelectedClassesList((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        monthlyFee: newFee,
      };
      return next;
    });
  }

  const primarySelectedClass = availableClasses.find(
    (c) => c.id === selectedClassesList[0]?.classId
  );
  const selectedClass = primarySelectedClass;
  const basePrice = Number(
    selectedClassesList
      .reduce((sum, item) => sum + (Number(item.monthlyFee) || 0), 0)
      .toFixed(2)
  );
  const durationMonths = Math.max(
    ...selectedClassesList.map((item) => {
      const cls = availableClasses.find((c) => c.id === item.classId);
      return cls?.course.durationMonths || 1;
    }),
    1
  );

  // Cálculo Dinâmico do Desconto de Pontualidade (Até o Vencimento)
  let finalPrice = basePrice;
  let discountAmount = 0;

  if (discountMode === "UNTIL_DUE_VALUE") {
    if (priceUntilDueInput !== "") {
      const parsedUntilDue = Number(priceUntilDueInput);
      if (!isNaN(parsedUntilDue) && parsedUntilDue >= 0) {
        finalPrice = Math.min(parsedUntilDue, basePrice);
        discountAmount = Number((basePrice - finalPrice).toFixed(2));
      }
    }
  } else if (discountMode === "DISCOUNT_AMOUNT") {
    discountAmount = Math.min(discountAmountVal, basePrice);
    finalPrice = Number((basePrice - discountAmount).toFixed(2));
  } else {
    // PERCENTAGE
    discountAmount = Number(((basePrice * (discountPercent / 100)).toFixed(2)));
    finalPrice = Number((basePrice - discountAmount).toFixed(2));
  }

  const effectiveDiscountPercent =
    basePrice > 0 ? Number(((discountAmount / basePrice) * 100).toFixed(2)) : 0;

  const totalTuitionContract = Number((finalPrice * durationMonths).toFixed(2));

  function buildCustomScheduleRows(
    startYM: string,
    endYM: string,
    targetDueDay: number,
    nominalVal: number,
    firstExactOverride?: string
  ) {
    if (!startYM || !endYM) return [];
    const [sY, sM] = startYM.split("-").map(Number);
    const [eY, eM] = endYM.split("-").map(Number);
    if (!sY || !sM || !eY || !eM) return [];

    const diffMonths = (eY - sY) * 12 + (eM - sM);
    if (diffMonths < 0) return [];
    const safeCount = Math.min(diffMonths + 1, 24);
    const dayStr = String(Math.min(28, Math.max(1, targetDueDay))).padStart(2, "0");

    const rows: Array<{ dueDate: string; nominalAmount: number }> = [];
    for (let i = 0; i < safeCount; i++) {
      const d = new Date(sY, sM - 1 + i, 1);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const defaultDate = `${y}-${m}-${dayStr}`;
      rows.push({
        dueDate: i === 0 && firstExactOverride ? firstExactOverride : defaultDate,
        nominalAmount: nominalVal,
      });
    }
    return rows;
  }

  function handleToggleCustomSchedule(checked: boolean) {
    setCustomScheduleEnabled(checked);
    if (checked) {
      const startYM = customStartMonth || firstDate.slice(0, 7);
      const endYM = customEndMonth || startYM;
      const rows = buildCustomScheduleRows(
        startYM,
        endYM,
        dueDay,
        basePrice,
        customFirstExactDate
      );
      setCustomInstallments(
        rows.length > 0
          ? rows
          : [{ dueDate: firstDate, nominalAmount: basePrice }]
      );
    }
  }

  function refreshCustomSchedule(
    nextStartYM = customStartMonth,
    nextEndYM = customEndMonth,
    nextDueDay = dueDay,
    nextNominal = basePrice,
    nextFirstExact = customFirstExactDate
  ) {
    const rows = buildCustomScheduleRows(
      nextStartYM,
      nextEndYM,
      nextDueDay,
      nextNominal,
      nextFirstExact
    );
    if (rows.length > 0) {
      setCustomInstallments(rows);
    }
  }

  function formatMonthLabel(dateStr: string) {
    const [y, m] = dateStr.split("-").map(Number);
    if (!y || !m) return dateStr;
    const monthsPt = [
      "Jan", "Fev", "Mar", "Abr", "Mai", "Jun",
      "Jul", "Ago", "Set", "Out", "Nov", "Dez",
    ];
    return `${monthsPt[m - 1] || m}/${y}`;
  }

  const effectiveCustomCount =
    customScheduleEnabled && customInstallments.length > 0
      ? customInstallments.length
      : null;

  const totalContractMonths = effectiveCustomCount
    ? effectiveCustomCount
    : billingMethod === "CREDIT_CARD_RECURRENT"
    ? Math.max(1, recurrentInstallments)
    : durationMonths;

  // Cota mensal de material integrada junto com as mensalidades (somente se diluído)
  const activeMaterialDivisor =
    billingMethod === "CREDIT_CARD_RECURRENT"
      ? totalContractMonths
      : Math.max(1, materialInstallments);
  const monthlyMaterial =
    isMaterialDiluted && materialFee > 0
      ? Number((materialFee / activeMaterialDivisor).toFixed(2))
      : 0;
  const finalCombinedMonthlyInvoice = Number((finalPrice + monthlyMaterial).toFixed(2));
  const totalTuitionForPlan =
    customScheduleEnabled && customInstallments.length > 0
      ? Number(
          customInstallments
            .reduce((sum, item) => {
              const rowDisc = Math.min(discountAmount, Number(item.nominalAmount || 0));
              return sum + Math.max(0, Number(item.nominalAmount || 0) - rowDisc);
            }, 0)
            .toFixed(2)
        )
      : Number((finalPrice * totalContractMonths).toFixed(2));
  const grandTotal = Number((totalTuitionForPlan + materialFee).toFixed(2));

  const isExternalPayment = billingMethod === "EXTERNAL_PAYMENT";

  function getExternalPaymentLabel() {
    switch (externalPaymentMethod) {
      case "CREDIT_CARD":
        return externalPaymentInstallments > 1
          ? `Cartão de Crédito (${externalPaymentInstallments}x)`
          : "Cartão de Crédito (À Vista)";
      case "PIX":
        return "À Vista — PIX";
      case "CASH":
        return "À Vista — Dinheiro";
      case "DEBIT_CARD":
        return "À Vista — Cartão de Débito";
      case "BOLETO":
        return "Boleto Externo";
      case "BANK_TRANSFER":
        return "Transferência Bancária";
      default:
        return "À Vista";
    }
  }

  function detectCardBrand(num: string) {
    const clean = num.replace(/\D/g, "");
    if (clean.startsWith("4")) return "Visa";
    if (/^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/.test(clean)) return "Mastercard";
    if (/^(4011|4312|4389|4514|4576|5041|5066|5067|6277|6362|6363|6504|6505|6507|6509|6516|6550)/.test(clean)) return "Elo";
    if (/^(34|37)/.test(clean)) return "Amex";
    if (/^(38|60)/.test(clean)) return "Hipercard";
    return "";
  }

  function formatCardNumber(val: string) {
    const clean = val.replace(/\D/g, "").slice(0, 16);
    return clean.replace(/(\d{4})/g, "$1 ").trim();
  }

  // Bloqueia envio acidental do formulário ao pressionar Enter em qualquer campo
  function handleFormKeyDown(e: React.KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Enter") {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "SELECT") {
        e.preventDefault();
      }
    }
  }

  // Abre modal de confirmação somente após clique explícito no botão de finalizar e validação dos campos
  function handleRequestSubmit() {
    if (isPending || submittingRef.current) return;
    setFeedback(null);

    if (formRef.current && !formRef.current.reportValidity()) {
      return;
    }

    setShowConfirmModal(true);
  }

  async function executeSubmit() {
    if (isPending || submittingRef.current) return;
    submittingRef.current = true;
    setShowConfirmModal(false);
    setFeedback(null);
    setIsPending(true);

    const effectiveGuardian = isSelfResponsible
      ? {
          fullName: student.fullName,
          cpf: student.cpf,
          email: student.email,
          phone: student.phone,
          relationship: "Próprio Aluno",
          address: student.address,
        }
      : guardian;

    try {
      const cleanCardNum = creditCard.number.replace(/\D/g, "");
      const isCardRequired = billingMethod === "CREDIT_CARD_RECURRENT";
      const hasCardProvided = cleanCardNum.length >= 13;

      const response = await createEnrollmentAction({
        classId: selectedClassesList[0]?.classId,
        selectedClasses: selectedClassesList.map((item) => ({
          classId: item.classId,
          monthlyFee: item.monthlyFee,
        })),
        billingGatewayAccount,
        billingMethod,
        externalPayment: isExternalPayment
          ? {
              method: externalPaymentMethod,
              installments:
                externalPaymentMethod === "CREDIT_CARD" ? externalPaymentInstallments : 1,
              paidAt: externalPaymentPaidAt,
              notes: externalPaymentNotes.trim() || undefined,
            }
          : undefined,
        creditCardInstallments:
          billingMethod === "CREDIT_CARD_INSTALLMENTS" ? creditCardInstallments : undefined,
        recurrentInstallments:
          billingMethod === "CREDIT_CARD_RECURRENT"
            ? effectiveCustomCount || recurrentInstallments
            : undefined,
        creditCard:
          !isExternalPayment && (isCardRequired || hasCardProvided)
            ? {
                holderName: creditCard.holderName,
                number: cleanCardNum,
                expiryMonth: creditCard.expiryMonth,
                expiryYear: creditCard.expiryYear,
                ccv: creditCard.ccv,
                postalCode: creditCard.postalCode || undefined,
              }
            : undefined,
        monthlyTuitionFee: basePrice,
        enrollmentFee: 0,
        materialFee,
        materialInstallments: isMaterialDiluted
          ? billingMethod === "CREDIT_CARD_RECURRENT"
            ? effectiveCustomCount || recurrentInstallments
            : materialInstallments
          : 1,
        materialPaymentMode,
        unifyWithExistingInvoices: isExternalPayment ? false : unifyWithExistingInvoices,
        discountAmount,
        discountPercentage: effectiveDiscountPercent,
        discountReason: discountAmount > 0 ? "Desconto de Pontualidade (Até o Vencimento)" : undefined,
        dueDay,
        enrollmentDate,
        materialPaidAt: !isMaterialDiluted && materialFee > 0 ? materialPaidAt : undefined,
        firstInstallmentDate:
          customScheduleEnabled && customInstallments[0]?.dueDate
            ? customInstallments[0].dueDate
            : firstDate,
        customScheduleEnabled,
        customInstallments: customScheduleEnabled ? customInstallments : undefined,
        isSelfResponsible,
        guardian: effectiveGuardian,
        student,
      });

      if (response.success) {
        setFeedback({
          type: "success",
          text: response.message,
        });

        const allCourseNames = selectedClassesList
          .map((item) => availableClasses.find((c) => c.id === item.classId)?.course.name)
          .filter(Boolean)
          .join(" + ");
        const allClassNames = selectedClassesList
          .map((item) => availableClasses.find((c) => c.id === item.classId)?.name)
          .filter(Boolean)
          .join(" + ");

        // Monta os dados do Comprovante de Matrícula para impressão
        const receipt: EnrollmentReceiptData = {
          enrollmentNumber: response.enrollmentNumber,
          enrollmentDate: (response as any).enrollmentDate || `${enrollmentDate}T12:00:00`,
          status: "ACTIVE",
          student: {
            fullName: student.fullName,
            cpf: student.cpf,
            birthDate: student.birthDate,
            email: student.email,
            phone: student.phone,
            address: student.address,
          },
          guardian: {
            fullName: effectiveGuardian.fullName,
            cpf: effectiveGuardian.cpf,
            relationship: isSelfResponsible
              ? "Próprio Aluno (Maior de 18 anos)"
              : effectiveGuardian.relationship,
            phone: effectiveGuardian.phone,
            email: effectiveGuardian.email,
            address: effectiveGuardian.address,
          },
          course: {
            name: (response as any).courseName || allCourseNames || primarySelectedClass?.course.name || "Cursos Isolados",
            durationMonths,
            basePrice,
          },
          classItem: {
            name: (response as any).className || allClassNames || primarySelectedClass?.name || "Turma Geral",
            shift: primarySelectedClass?.shift || "MORNING",
            room: "Salas Integradas Call",
            startDate: "2026-02-01",
            endDate: "2026-11-30",
          },
          financial: {
            enrollmentFee,
            isFeePaid: enrollmentFee === 0,
            materialFee,
            monthlyPrice: finalPrice,
            discountPercent,
            discountAmount,
            dueDay,
            totalInstallments: durationMonths,
            paymentMethodLabel:
              billingMethod === "EXTERNAL_PAYMENT"
                ? `Pagamento Externo — ${getExternalPaymentLabel()} (Quitado)`
                : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                ? `Cartão de Crédito (${creditCardInstallments}x)`
                : billingMethod === "CREDIT_CARD_RECURRENT"
                ? `Cartão Recorrente (${recurrentInstallments}x Débito Mensal)`
                : "Carnê Mensal (Boleto & PIX)",
          },
        };
        setCreatedReceiptData(receipt);

        // Monta os dados da Folha de Acesso do Responsável para impressão
        const accessSheetData: GuardianAccessSheetData = {
          enrollmentNumber: response.enrollmentNumber,
          issuedAt: (response as any).enrollmentDate || `${enrollmentDate}T12:00:00`,
          student: {
            fullName: student.fullName,
            cpf: student.cpf,
            birthDate: student.birthDate,
          },
          guardian: {
            fullName: effectiveGuardian.fullName,
            cpf: effectiveGuardian.cpf,
            email: response.guardianAccess?.email || effectiveGuardian.email,
            phone: effectiveGuardian.phone,
            relationship: effectiveGuardian.relationship,
          },
          credentials: {
            portalUrl: "/portal-do-responsavel",
            loginEmail: response.guardianAccess?.email || effectiveGuardian.email,
            initialPassword: response.guardianAccess?.tempPassword || "Pais@2026",
          },
          course: {
            name: (response as any).courseName || allCourseNames || primarySelectedClass?.course.name || "Cursos Isolados",
            className: (response as any).className || allClassNames || primarySelectedClass?.name || "Turma Geral",
            shift: primarySelectedClass?.shift || "MORNING",
            dueDay,
            monthlyPrice: finalPrice,
            materialFee,
            totalInstallments: durationMonths,
            paymentMethodLabel:
              billingMethod === "EXTERNAL_PAYMENT"
                ? `Pagamento Externo — ${getExternalPaymentLabel()} (Quitado)`
                : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                ? `Cartão de Crédito (${creditCardInstallments}x)`
                : billingMethod === "CREDIT_CARD_RECURRENT"
                ? `Cartão Recorrente (${recurrentInstallments}x Débito Mensal)`
                : "Carnê Mensal (Boleto & PIX)",
          },
        };
        setCreatedGuardianAccessData(accessSheetData);
        setCreatedEnrollmentId(response.enrollmentId);

        if (response.enrollmentFeeCharge) {
          setFeeChargeModal({
            ...response.enrollmentFeeCharge,
            enrollmentId: response.enrollmentId,
            enrollmentNumber: response.enrollmentNumber,
            isPaid: false,
          });
          setPaymentTab("PIX");
          setPosStep("CONFIG");
        } else {
          // Se não há taxa imediata, abre direto a folha de acesso do responsável
          setShowGuardianAccessModal(true);
        }
      } else {
        setFeedback({
          type: "error",
          text: response.error || "Ocorreu um erro ao processar a matrícula.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro de conexão ao enviar a matrícula.",
      });
    } finally {
      submittingRef.current = false;
      setIsPending(false);
    }
  }

  // Baixa Imediata da Taxa de Matrícula (PIX / Dinheiro Balcão)
  async function handleConfirmFeePayment() {
    if (!feeChargeModal) return;
    setSimulatingPayment(true);

    try {
      const res = await recordPaymentAction({
        invoiceId: feeChargeModal.invoiceId,
        amountPaid: feeChargeModal.amount,
        penaltyAmount: 0,
        interestAmount: 0,
        discountGiven: 0,
        paymentMethod: "PIX",
        transactionReference: `PIX_BALCAO_${Date.now()}`,
      });

      if (res.success) {
        setFeeChargeModal((prev) => (prev ? { ...prev, isPaid: true } : null));
        if (createdReceiptData) {
          setCreatedReceiptData({
            ...createdReceiptData,
            financial: {
              ...createdReceiptData.financial,
              isFeePaid: true,
            },
          });
        }
        setShowReceiptModal(true);
      } else {
        alert("Erro ao confirmar pagamento: " + res.error);
      }
    } catch (e: any) {
      alert("Erro ao processar baixa: " + e?.message);
    } finally {
      setSimulatingPayment(false);
    }
  }

  // Aprovação via Maquininha SmartPOS
  async function handleApproveOnPos(cardBrand: string = "VISA") {
    if (!feeChargeModal) return;
    setSimulatingPayment(true);

    try {
      const res = await completePosPaymentAction({
        invoiceId: feeChargeModal.invoiceId,
        paymentType: posType,
        installments: posInstallments,
        cardBrand,
      });

      if (res.success && res.data) {
        setPosStep("APPROVED");
        setPosResult({
          cardBrand: res.data.cardBrand || cardBrand,
          nsu: res.data.nsu || "NSU-LOCAL",
        });

        if (createdReceiptData) {
          setCreatedReceiptData({
            ...createdReceiptData,
            financial: {
              ...createdReceiptData.financial,
              isFeePaid: true,
            },
          });
        }

        setTimeout(() => {
          setFeeChargeModal(null);
          setShowReceiptModal(true);
        }, 1800);
      }
    } catch (e: any) {
      alert("Erro ao aprovar no terminal: " + e?.message);
    } finally {
      setSimulatingPayment(false);
    }
  }

  function handleCopyPix() {
    if (!feeChargeModal) return;
    navigator.clipboard.writeText(feeChargeModal.pixCopiaECola);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 2500);
  }

  return (
    <>
      <form
        ref={formRef}
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={handleFormKeyDown}
        className="space-y-8"
      >
        {feedback && (
          <div
            className={`p-4 rounded-xl flex items-center justify-between gap-3 ${
              feedback.type === "success"
                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                : "bg-rose-50 text-rose-800 border border-rose-200"
            }`}
          >
            <div className="flex items-center gap-3">
              {feedback.type === "success" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertCircle className="h-5 w-5 text-rose-600 flex-shrink-0" />
              )}
              <p className="text-sm font-medium">{feedback.text}</p>
            </div>
            {createdReceiptData && (
              <Button
                type="button"
                size="sm"
                onClick={() => setShowReceiptModal(true)}
                className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 text-xs shadow-sm"
              >
                <Printer className="h-4 w-4" />
                Imprimir Comprovante
              </Button>
            )}
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-2">
          {/* Bloco 1: Dados do Aluno */}
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-indigo-600" />
                  1. Dados Cadastrais do Aluno
                </CardTitle>
                <Badge
                  variant={isAdult ? "success" : "secondary"}
                  className="text-[11px] font-semibold"
                >
                  {studentAge > 0 ? `${studentAge} anos` : "Data de Nascimento"} • {isAdult ? "Maior de 18" : "Menor de idade"}
                </Badge>
              </div>
              <CardDescription>
                Informações para diário acadêmico, frequência e contrato escolar
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="studentName">Nome Completo do Aluno *</Label>
                <Input
                  id="studentName"
                  required
                  placeholder="Ex: Gabriel Silva Santos"
                  value={student.fullName}
                  onChange={(e) => handleStudentChange("fullName", e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="studentBirth">Data de Nascimento *</Label>
                  <Input
                    id="studentBirth"
                    type="date"
                    required
                    value={student.birthDate}
                    onChange={(e) => handleBirthDateChange(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="studentCpf">
                    CPF do Aluno {isSelfResponsible ? "*" : "(Opcional se menor)"}
                  </Label>
                  <Input
                    id="studentCpf"
                    required={isSelfResponsible}
                    maxLength={14}
                    placeholder={isSelfResponsible ? "000.000.000-00 (Obrigatório)" : "Opcional"}
                    value={student.cpf}
                    onChange={(e) => handleStudentChange("cpf", e.target.value)}
                  />
                </div>
              </div>

              {/* Bloco de Opção para Aluno Maior de 18 Anos */}
              <div className={`p-3.5 rounded-xl border transition-all ${
                isSelfResponsible
                  ? "bg-indigo-50/80 border-indigo-300 shadow-xs"
                  : isAdult
                  ? "bg-slate-50 border-slate-200 hover:border-slate-300"
                  : "bg-amber-50/50 border-amber-200/60"
              }`}>
                {isAdult ? (
                  <label className="flex items-start gap-3 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isSelfResponsible}
                      onChange={(e) => toggleSelfResponsible(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 font-bold text-xs text-slate-900">
                        <ShieldCheck className="h-4 w-4 text-indigo-600" />
                        <span>Aluno maior de 18 anos é o próprio responsável financeiro</span>
                      </div>
                      <p className="text-[11px] text-slate-500 leading-tight">
                        O próprio aluno responderá pelas faturas, boletos, PIX e assinará o contrato educacional.
                      </p>
                    </div>
                  </label>
                ) : (
                  <div className="flex items-center gap-2 text-amber-800 text-xs">
                    <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                    <span>
                      Aluno menor de 18 anos ({studentAge} anos). É obrigatório o cadastro de um responsável legal (Pai, Mãe ou Tutor).
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="studentPhone">
                    Telefone / WhatsApp {isSelfResponsible ? "*" : ""}
                  </Label>
                  <Input
                    id="studentPhone"
                    required={isSelfResponsible}
                    placeholder="(11) 98888-7777"
                    value={student.phone}
                    onChange={(e) => handleStudentChange("phone", e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="studentEmail">
                    E-mail {isSelfResponsible ? "* (Para faturas)" : ""}
                  </Label>
                  <Input
                    id="studentEmail"
                    type="email"
                    required={isSelfResponsible}
                    placeholder="aluno@email.com"
                    value={student.email}
                    onChange={(e) => handleStudentChange("email", e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="studentAddress">Endereço Residencial</Label>
                <Input
                  id="studentAddress"
                  placeholder="Rua, Número, Bairro, Cidade - UF"
                  value={student.address}
                  onChange={(e) => handleStudentChange("address", e.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          {/* Bloco 2: Responsável Legal / Financeiro */}
          <Card className="border-slate-200 shadow-sm flex flex-col justify-between">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-indigo-600" />
                  2. Responsável Legal / Financeiro (Pagador)
                </CardTitle>
                {isSelfResponsible && (
                  <Badge variant="success" className="text-[10px]">
                    Titular Próprio
                  </Badge>
                )}
              </div>
              <CardDescription>
                Titular para emissão de cobranças, boletos e termo de adesão
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 flex-1">
              {isSelfResponsible ? (
                <div className="h-full flex flex-col justify-between p-4 rounded-xl bg-gradient-to-br from-indigo-50/90 via-white to-blue-50/50 border border-indigo-200 space-y-4">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-2 text-indigo-950 font-bold text-sm">
                      <CheckCircle2 className="h-5 w-5 text-indigo-600" />
                      <span>Aluno Maior de Idade Vinculado como Titular</span>
                    </div>
                    <p className="text-xs text-indigo-900/80 leading-relaxed">
                      Por ter <strong>{studentAge} anos</strong> e ter optado por responder financeiramente, todas as mensalidades, carnês, baixas em maquininha e comunicações financeiras serão geradas diretamente em seu nome.
                    </p>

                    <div className="p-3 bg-white rounded-lg border border-indigo-100 text-xs space-y-2 text-slate-700 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Titular Financeiro:</span>
                        <strong className="text-slate-900 font-semibold">
                          {student.fullName || "(Preencha o nome do aluno ao lado)"}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">CPF do Pagador:</span>
                        <span className="font-mono font-medium text-slate-900">
                          {student.cpf || "(Preencha o CPF ao lado)"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">Contato:</span>
                        <span>{student.phone || "Sem telefone"}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-400">E-mail:</span>
                        <span>{student.email || "Sem e-mail"}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                        <span className="text-slate-400">Vínculo:</span>
                        <Badge variant="outline" className="text-[10px] bg-indigo-50/60 text-indigo-700 border-indigo-200">
                          Próprio Aluno (Titular)
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-indigo-100/80">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => toggleSelfResponsible(false)}
                      className="w-full text-xs text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border-slate-200"
                    >
                      Desejo cadastrar outro responsável (Pais / Terceiro)
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <Label htmlFor="guardianName">Nome Completo do Responsável *</Label>
                    <Input
                      id="guardianName"
                      required
                      placeholder="Ex: Maria de Fátima Silva"
                      value={guardian.fullName}
                      onChange={(e) => setGuardian({ ...guardian, fullName: e.target.value })}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="guardianCpf">CPF do Responsável *</Label>
                      <Input
                        id="guardianCpf"
                        required
                        maxLength={14}
                        placeholder="123.456.789-01"
                        value={guardian.cpf}
                        onChange={(e) => setGuardian({ ...guardian, cpf: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="guardianRel">Parentesco *</Label>
                      <Input
                        id="guardianRel"
                        required
                        placeholder="Ex: Mãe, Pai, Tutor"
                        value={guardian.relationship}
                        onChange={(e) => setGuardian({ ...guardian, relationship: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <Label htmlFor="guardianPhone">Telefone / WhatsApp *</Label>
                      <Input
                        id="guardianPhone"
                        required
                        placeholder="(11) 99999-8888"
                        value={guardian.phone}
                        onChange={(e) => setGuardian({ ...guardian, phone: e.target.value })}
                      />
                    </div>
                    <div>
                      <Label htmlFor="guardianEmail">E-mail para Boletos *</Label>
                      <Input
                        id="guardianEmail"
                        type="email"
                        required
                        placeholder="responsavel@email.com"
                        value={guardian.email}
                        onChange={(e) => setGuardian({ ...guardian, email: e.target.value })}
                      />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="guardianAddress">Endereço Residencial</Label>
                    <Input
                      id="guardianAddress"
                      placeholder="Rua, Número, Bairro, Cidade - UF"
                      value={guardian.address}
                      onChange={(e) => setGuardian({ ...guardian, address: e.target.value })}
                    />
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Bloco 3: Turma, Mensalidade, Material & Cobrança */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-base">
              3. Parâmetros de Mensalidades & Plano de Cobrança
            </CardTitle>
            <CardDescription>
              Configuração da mensalidade do cursinho, taxa de material didático e cronograma de cobrança
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Banner Temporário de Transição: Cadastramento com Pagamento Externo */}
            <div
              className={`p-4 rounded-xl border-2 transition-all ${
                isExternalPayment
                  ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20"
                  : "border-amber-200 bg-amber-50/50 hover:border-amber-300"
              }`}
            >
              <label
                htmlFor="externalPaymentQuickToggle"
                className="flex items-start justify-between gap-3 cursor-pointer select-none"
              >
                <div className="flex items-start gap-3">
                  <input
                    id="externalPaymentQuickToggle"
                    type="checkbox"
                    checked={isExternalPayment}
                    onChange={(e) =>
                      setBillingMethod(e.target.checked ? "EXTERNAL_PAYMENT" : "BOLETO_PIX")
                    }
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        Cadastramento Externo — Pagamento já realizado fora da plataforma
                      </span>
                      <Badge
                        variant={isExternalPayment ? "success" : "secondary"}
                        className={
                          isExternalPayment
                            ? "text-[10px]"
                            : "bg-amber-100 text-amber-900 border-amber-300 text-[10px]"
                        }
                      >
                        {isExternalPayment ? "✓ Ativo (Sem Cobrança Asaas)" : "Modo Transição"}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 leading-snug">
                      Marque esta opção se o responsável <strong>já pagou no sistema anterior ou por fora</strong>. O aluno será matriculado, a conta/login do responsável será criada normalmente já marcada como <strong>quitada</strong> e <strong>nenhuma cobrança será enviada ao Asaas</strong>.
                    </p>
                  </div>
                </div>
              </label>
            </div>

            {/* Bloco de Destino do Faturamento: Call Cursos Isolados vs Curso Parceiro */}
            {!isExternalPayment && (
            <div className="p-4 rounded-xl border border-slate-200 bg-gradient-to-r from-slate-50 via-indigo-50/20 to-slate-50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-indigo-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Origem do Faturamento & Conta Asaas
                  </span>
                </div>
                <Badge
                  variant={billingGatewayAccount === "CALL" ? "default" : "secondary"}
                  className={billingGatewayAccount === "CALL" ? "bg-indigo-600 text-white" : "bg-amber-100 text-amber-800 border-amber-300"}
                >
                  {billingGatewayAccount === "CALL" ? "✓ Conta Principal (Call Cursos)" : "✓ Conta Parceiro (API Externa)"}
                </Badge>
              </div>

              <p className="text-xs text-slate-600">
                Selecione a conta e chave de API do Asaas onde a mensalidade, material didático e cobranças deste aluno serão faturadas:
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* Opção 1: Call Cursos Isolados */}
                <div
                  onClick={() => setBillingGatewayAccount("CALL")}
                  className={`relative flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    billingGatewayAccount === "CALL"
                      ? "border-indigo-600 bg-white ring-2 ring-indigo-500/20 shadow-xs"
                      : "border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <input
                    type="radio"
                    id="accountCall"
                    name="billingGatewayAccountRadio"
                    checked={billingGatewayAccount === "CALL"}
                    onChange={() => setBillingGatewayAccount("CALL")}
                    className="mt-0.5 h-4 w-4 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="accountCall" className="space-y-1 cursor-pointer">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        Call Cursos Isolados
                      </span>
                      <span className="text-[10px] bg-indigo-50 text-indigo-700 font-semibold px-1.5 py-0.5 rounded border border-indigo-200">
                        Principal
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Fatura via API Asaas do Call. Todas as cobranças (mensalidades e material) são geradas na conta bancária oficial do Call.
                    </p>
                  </label>
                </div>

                {/* Opção 2: Curso Parceiro */}
                <div
                  onClick={() => setBillingGatewayAccount("PARTNER")}
                  className={`relative flex items-start gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    billingGatewayAccount === "PARTNER"
                      ? "border-amber-600 bg-white ring-2 ring-amber-500/20 shadow-xs"
                      : "border-slate-200 bg-white/70 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  <input
                    type="radio"
                    id="accountPartner"
                    name="billingGatewayAccountRadio"
                    checked={billingGatewayAccount === "PARTNER"}
                    onChange={() => setBillingGatewayAccount("PARTNER")}
                    className="mt-0.5 h-4 w-4 text-amber-600 focus:ring-amber-500 cursor-pointer"
                  />
                  <label htmlFor="accountPartner" className="space-y-1 cursor-pointer">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-slate-900">
                        Curso Parceiro / Instituição Parceira
                      </span>
                      <span className="text-[10px] bg-amber-50 text-amber-800 font-semibold px-1.5 py-0.5 rounded border border-amber-200">
                        API Parceira
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-snug">
                      Fatura via API Asaas Parceira dedicada. As mensalidades e materiais são roteados automaticamente para a conta do parceiro.
                    </p>
                  </label>
                </div>
              </div>
            </div>
            )}

            {/* Bloco de Seleção de Cursos & Turmas (Suporte a Múltiplos Cursos) */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wider text-slate-800 block">
                    Cursos & Turmas do Aluno *
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    Selecione uma ou mais disciplinas para o aluno (Ex: Biologia Isolada, Química, Redação).
                  </p>
                </div>
                {selectedClassesList.length > 1 && (
                  <Badge variant="outline" className="border-indigo-300 bg-indigo-50 text-indigo-800 text-xs py-0.5">
                    ✓ {selectedClassesList.length} Cursos no Mesmo Contrato
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                {selectedClassesList.map((row, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-slate-50 transition-colors grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
                  >
                    <div className="md:col-span-1 flex items-center gap-1.5 md:mb-2">
                      <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shadow-xs">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-semibold text-slate-700 md:hidden">Curso #{idx + 1}</span>
                    </div>

                    <div className="md:col-span-6">
                      <Label htmlFor={`class-select-${idx}`} className="text-xs font-semibold text-slate-700 mb-1 block">
                        Turma / Disciplina *
                      </Label>
                      <select
                        id={`class-select-${idx}`}
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium text-slate-800"
                        value={row.classId}
                        onChange={(e) => handleClassRowChange(idx, e.target.value)}
                      >
                        {availableClasses.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name} ({item.course.name} - {item.shift})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-4">
                      <Label htmlFor={`class-fee-${idx}`} className="text-xs font-semibold text-slate-700 mb-1 block">
                        Mensalidade deste Curso (R$) *
                      </Label>
                      <Input
                        id={`class-fee-${idx}`}
                        type="number"
                        min={0}
                        step="0.01"
                        value={row.monthlyFee}
                        onChange={(e) => handleClassRowFeeChange(idx, Number(e.target.value))}
                        className="h-9 bg-white font-semibold text-indigo-900 text-xs"
                        required
                      />
                    </div>

                    <div className="md:col-span-1 flex justify-end">
                      {selectedClassesList.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveClass(idx)}
                          className="h-9 w-9 p-0 text-red-500 hover:text-red-700 hover:bg-red-50"
                          title="Remover este curso"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <div className="h-9 w-9" />
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddClass}
                  className="flex items-center gap-1.5 text-xs text-indigo-700 border-indigo-200 hover:bg-indigo-50 font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  + Adicionar Outro Curso / Turma (Ex: Biologia, Redação, Química...)
                </Button>

                <div className="text-xs text-slate-600 bg-indigo-50/80 border border-indigo-100 px-3 py-1.5 rounded-lg">
                  Soma das mensalidades base: <span className="font-bold text-indigo-900">{formatCurrency(basePrice)}/mês</span>
                </div>
              </div>
            </div>

            {/* Linha 2: Data da Matrícula, Vencimento, Início e Material */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-3 border-t border-slate-100">
              <div>
                <Label htmlFor="enrollmentDateInput">Data da Matrícula *</Label>
                <Input
                  id="enrollmentDateInput"
                  type="date"
                  className="w-full h-9 mt-1"
                  required
                  value={enrollmentDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEnrollmentDate(val);
                    if (!materialPaidAtCustom) {
                      setMaterialPaidAt(val);
                    }
                    if (!externalPaymentPaidAtCustom) {
                      setExternalPaymentPaidAt(val);
                    }
                  }}
                />
                <span className="text-[11px] text-slate-400">
                  Pode ser retroativa (sai no comprovante e carnê)
                </span>
              </div>

              <div>
                <Label htmlFor="dueDay">Dia de Vencimento Mensal *</Label>
                <select
                  id="dueDay"
                  className="w-full h-9 mt-1 rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                  value={dueDay}
                  onChange={(e) => {
                    const nextDay = Number(e.target.value);
                    setDueDay(nextDay);
                    if (customScheduleEnabled) {
                      refreshCustomSchedule(customStartMonth, customEndMonth, nextDay);
                    }
                  }}
                >
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      Dia {String(d).padStart(2, "0")} de cada mês {d === 10 ? "(Padrão)" : ""}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-slate-400">Data limite para o desconto de pontualidade</span>
              </div>

              <div>
                <Label htmlFor="firstDate">Mês da 1ª Mensalidade *</Label>
                <Input
                  id="firstDate"
                  type="date"
                  className="w-full h-9 mt-1"
                  required
                  value={firstDate}
                  onChange={(e) => setFirstDate(e.target.value)}
                />
                <span className="text-[11px] text-slate-400">Início do cronograma de parcelas</span>
              </div>

              <div>
                <Label htmlFor="materialFee" className="flex items-center justify-between gap-2">
                  <span>Taxa de Material (R$)</span>
                  <label
                    htmlFor="isMaterialDiluted"
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      id="isMaterialDiluted"
                      checked={isMaterialDiluted}
                      onChange={(e) => setIsMaterialDiluted(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    />
                    Diluído na mensalidade
                  </label>
                </Label>
                <div className="flex gap-2 mt-1">
                  <Input
                    id="materialFee"
                    type="number"
                    min={0}
                    step="0.01"
                    className="h-9 flex-1"
                    value={materialFee}
                    onChange={(e) => setMaterialFee(Number(e.target.value))}
                  />
                  {isMaterialDiluted && billingMethod !== "CREDIT_CARD_RECURRENT" && (
                    <select
                      aria-label="Dividir taxa de material em quantas vezes na mensalidade"
                      value={materialInstallments}
                      onChange={(e) => setMaterialInstallments(Number(e.target.value))}
                      className="h-9 rounded-md border border-indigo-200 bg-indigo-50/50 px-2.5 text-xs font-semibold text-indigo-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                    >
                      {Array.from({ length: Math.max(12, durationMonths) }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>
                          {n}x {materialFee > 0 ? `(${formatCurrency(materialFee / n)}/mês)` : ""}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <span className="text-[11px] font-medium block mt-1">
                  {isMaterialDiluted ? (
                    <span className="text-indigo-700">
                      {billingMethod === "CREDIT_CARD_RECURRENT"
                        ? `Diluído em ${recurrentInstallments}x no cartão recorrente (${formatCurrency(monthlyMaterial)}/mês)`
                        : `Diluído em ${materialInstallments}x na mensalidade (${formatCurrency(monthlyMaterial)}/mês)`}
                    </span>
                  ) : (
                    <span className="text-amber-700">
                      Pagamento à vista no cursinho (não soma na mensalidade)
                    </span>
                  )}
                </span>

                {!isMaterialDiluted && materialFee > 0 && (
                  <div className="mt-2 pt-2 border-t border-amber-200/70">
                    <Label htmlFor="materialPaidAtInput" className="text-[11px] font-semibold text-amber-900">
                      Data do Recebimento no Cursinho:
                    </Label>
                    <Input
                      id="materialPaidAtInput"
                      type="date"
                      value={materialPaidAt}
                      onChange={(e) => {
                        setMaterialPaidAt(e.target.value);
                        setMaterialPaidAtCustom(true);
                      }}
                      className="h-8 text-xs mt-1 bg-amber-50/40 border-amber-200"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Bloco de Desconto de Pontualidade (Até a Data de Vencimento) */}
            <div className="p-4 rounded-xl border border-indigo-200/90 bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/40 space-y-3.5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100/80 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="p-1 rounded-md bg-indigo-600 text-white">
                    <Sparkles className="h-3.5 w-3.5" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-slate-900 block">
                      Desconto de Pontualidade (Até o Vencimento)
                    </span>
                    <span className="text-[11px] text-slate-500">
                      O responsável paga valor reduzido até o dia {dueDay}. Após a data, volta automaticamente para o valor normal.
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode("UNTIL_DUE_VALUE");
                      if (priceUntilDueInput === "" && discountAmount > 0) {
                        setPriceUntilDueInput(String(finalPrice));
                      }
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      discountMode === "UNTIL_DUE_VALUE"
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Valor até Vencimento (R$)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode("DISCOUNT_AMOUNT");
                      setDiscountAmountVal(discountAmount);
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      discountMode === "DISCOUNT_AMOUNT"
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Abatimento em R$
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode("PERCENTAGE");
                      setDiscountPercent(effectiveDiscountPercent);
                    }}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                      discountMode === "PERCENTAGE"
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Porcentagem (%)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                <div className="md:col-span-5 space-y-1.5">
                  {discountMode === "UNTIL_DUE_VALUE" && (
                    <>
                      <Label htmlFor="untilDuePrice" className="text-xs font-semibold text-slate-700">
                        Valor da Mensalidade até o Vencimento (R$) *
                      </Label>
                      <Input
                        id="untilDuePrice"
                        type="number"
                        min={0}
                        step="0.01"
                        value={priceUntilDueInput !== "" ? priceUntilDueInput : finalPrice}
                        onChange={(e) => setPriceUntilDueInput(e.target.value)}
                        placeholder={`Ex: 250 (Normal: ${basePrice})`}
                        className="bg-white font-bold text-indigo-900 h-9"
                      />
                      <p className="text-[11px] text-slate-500">
                        Exemplo: Digite <strong>250</strong> para cobrar R$ 250,00 até o dia {dueDay} (revertendo para {formatCurrency(basePrice)} após o vencimento).
                      </p>
                    </>
                  )}

                  {discountMode === "DISCOUNT_AMOUNT" && (
                    <>
                      <Label htmlFor="discountAmountInput" className="text-xs font-semibold text-slate-700">
                        Desconto / Abatimento até o Vencimento (R$) *
                      </Label>
                      <Input
                        id="discountAmountInput"
                        type="number"
                        min={0}
                        step="0.01"
                        value={discountAmountVal}
                        onChange={(e) => setDiscountAmountVal(Number(e.target.value))}
                        placeholder="Ex: 100"
                        className="bg-white font-bold text-indigo-900 h-9"
                      />
                      <p className="text-[11px] text-slate-500">
                        Valor deduzido caso o pagamento ocorra até a data de vencimento.
                      </p>
                    </>
                  )}

                  {discountMode === "PERCENTAGE" && (
                    <>
                      <Label htmlFor="discountPercentInput" className="text-xs font-semibold text-slate-700">
                        Bolsa / Desconto até o Vencimento (%) *
                      </Label>
                      <Input
                        id="discountPercentInput"
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={discountPercent}
                        onChange={(e) => setDiscountPercent(Number(e.target.value))}
                        placeholder="Ex: 15"
                        className="bg-white font-bold text-indigo-900 h-9"
                      />
                      <p className="text-[11px] text-slate-500">
                        Percentual aplicado sobre a mensalidade normal do curso.
                      </p>
                    </>
                  )}
                </div>

                {/* Card Comparativo Visual: Até o Vencimento vs Após o Vencimento */}
                <div className="md:col-span-7">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-emerald-800 flex items-center gap-1">
                        <Check className="h-3 w-3 text-emerald-600" />
                        Até o Vencimento (Dia {dueDay}):
                      </span>
                      <p className="text-lg font-black text-emerald-700">
                        {formatCurrency(finalPrice + monthlyMaterial)}
                      </p>
                      <span className="text-[10px] text-emerald-600 block">
                        {discountAmount > 0
                          ? `Desconto de ${formatCurrency(discountAmount)} (${effectiveDiscountPercent}%)`
                          : "Sem desconto de pontualidade"}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-0.5">
                      <span className="text-[10px] uppercase font-bold text-slate-600 flex items-center gap-1">
                        <AlertCircle className="h-3 w-3 text-amber-600" />
                        Após o Vencimento:
                      </span>
                      <p className="text-lg font-black text-slate-800">
                        {formatCurrency(basePrice + monthlyMaterial)}
                      </p>
                      <span className="text-[10px] text-rose-600 block font-medium">
                        Valor normal (+ 2% multa e 1% a.m.)
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bloco: Forma de Cobrança & Meio de Pagamento */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Forma de Cobrança & Meio de Pagamento *
                </Label>
                <Badge variant="outline" className="text-[10px] text-slate-500">
                  {billingMethod === "EXTERNAL_PAYMENT"
                    ? `Externo • ${getExternalPaymentLabel()}`
                    : billingMethod === "BOLETO_PIX"
                    ? "Carnê Bancário"
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? `Cartão ${creditCardInstallments}x`
                    : "Débito Automático"}
                </Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Opção 1: Carnê Mensal (Boleto & PIX) */}
                <div
                  onClick={() => setBillingMethod("BOLETO_PIX")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    billingMethod === "BOLETO_PIX"
                      ? "border-indigo-600 bg-indigo-50/30 ring-2 ring-indigo-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <input
                      type="radio"
                      id="methodBoleto"
                      name="billingMethodRadio"
                      checked={billingMethod === "BOLETO_PIX"}
                      onChange={() => setBillingMethod("BOLETO_PIX")}
                      className="h-4 w-4 text-indigo-600"
                    />
                    <label htmlFor="methodBoleto" className="text-xs font-bold text-slate-900 cursor-pointer">
                      Carnê Mensal (Boleto & PIX)
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Boletos e códigos PIX emitidos mês a mês para o responsável pagar no banco ou aplicativo.
                  </p>
                </div>

                {/* Opção 2: Cartão de Crédito - Parcelado */}
                <div
                  onClick={() => setBillingMethod("CREDIT_CARD_INSTALLMENTS")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    billingMethod === "CREDIT_CARD_INSTALLMENTS"
                      ? "border-indigo-600 bg-indigo-50/30 ring-2 ring-indigo-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <input
                      type="radio"
                      id="methodCardInstallments"
                      name="billingMethodRadio"
                      checked={billingMethod === "CREDIT_CARD_INSTALLMENTS"}
                      onChange={() => setBillingMethod("CREDIT_CARD_INSTALLMENTS")}
                      className="h-4 w-4 text-indigo-600"
                    />
                    <label htmlFor="methodCardInstallments" className="text-xs font-bold text-slate-900 cursor-pointer">
                      Cartão de Crédito (Parcelado)
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    O pai escolhe em quantas parcelas deseja dividir o curso completo no cartão (1x a 12x).
                  </p>
                </div>

                {/* Opção 3: Cartão de Crédito - Recorrência Mensal */}
                <div
                  onClick={() => setBillingMethod("CREDIT_CARD_RECURRENT")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    billingMethod === "CREDIT_CARD_RECURRENT"
                      ? "border-emerald-600 bg-emerald-50/30 ring-2 ring-emerald-500/20"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <input
                      type="radio"
                      id="methodCardRecurrent"
                      name="billingMethodRadio"
                      checked={billingMethod === "CREDIT_CARD_RECURRENT"}
                      onChange={() => setBillingMethod("CREDIT_CARD_RECURRENT")}
                      className="h-4 w-4 text-emerald-600"
                    />
                    <label htmlFor="methodCardRecurrent" className="text-xs font-bold text-slate-900 cursor-pointer flex items-center gap-1">
                      Cartão Recorrente
                      <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.5 rounded">
                        Débito Todo Mês
                      </span>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    A secretaria cadastra o cartão e o valor da mensalidade é cobrado todo mês sem ocupar o limite anual.
                  </p>
                </div>

                {/* Opção 4: Pagamento Externo (Transição / Já Pago Fora da Plataforma) */}
                <div
                  onClick={() => setBillingMethod("EXTERNAL_PAYMENT")}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                    billingMethod === "EXTERNAL_PAYMENT"
                      ? "border-emerald-600 bg-emerald-50/40 ring-2 ring-emerald-500/20"
                      : "border-amber-200 bg-amber-50/20 hover:border-amber-300"
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <input
                      type="radio"
                      id="methodExternalPayment"
                      name="billingMethodRadio"
                      checked={billingMethod === "EXTERNAL_PAYMENT"}
                      onChange={() => setBillingMethod("EXTERNAL_PAYMENT")}
                      className="h-4 w-4 text-emerald-600"
                    />
                    <label
                      htmlFor="methodExternalPayment"
                      className="text-xs font-bold text-slate-900 cursor-pointer flex items-center gap-1"
                    >
                      Pagamento Externo
                      <span className="text-[9px] bg-amber-100 text-amber-900 font-bold px-1.5 py-0.5 rounded">
                        Já Pago
                      </span>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500 pl-6">
                    Pago fora da plataforma (transição). Salva o aluno, cria o login do responsável já quitado e não gera cobrança no Asaas.
                  </p>
                </div>
              </div>

              {/* Bloco Condicional 0: Detalhes do Pagamento Externo (Transição) */}
              {billingMethod === "EXTERNAL_PAYMENT" && (
                <div className="p-4 rounded-xl border-2 border-emerald-300 bg-emerald-50/40 space-y-4 mt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/80 pb-2.5">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      <div>
                        <span className="text-xs font-bold text-emerald-950 block">
                          Detalhes do Pagamento Externo (Já Efetuado Fora da Plataforma)
                        </span>
                        <span className="text-[11px] text-emerald-800/80">
                          Informe apenas para registro interno e exibição no Portal do Responsável como assinatura/matrícula quitada.
                        </span>
                      </div>
                    </div>
                    <Badge className="bg-emerald-600 text-white font-bold text-[10px]">
                      ✓ Sem Cobrança no Asaas
                    </Badge>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-slate-800 block">
                      Como foi realizado o pagamento externo? *
                    </Label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      {(
                        [
                          { id: "CREDIT_CARD", label: "Cartão de Crédito" },
                          { id: "PIX", label: "À Vista (PIX)" },
                          { id: "CASH", label: "À Vista (Dinheiro)" },
                          { id: "DEBIT_CARD", label: "À Vista (Débito)" },
                          { id: "BOLETO", label: "Boleto Externo" },
                          { id: "BANK_TRANSFER", label: "Transferência" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setExternalPaymentMethod(opt.id)}
                          className={`px-3 py-2 rounded-lg border text-xs font-semibold transition-all text-center cursor-pointer ${
                            externalPaymentMethod === opt.id
                              ? "bg-emerald-600 text-white border-emerald-700 shadow-xs"
                              : "bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {externalPaymentMethod === "CREDIT_CARD" && (
                      <div>
                        <Label htmlFor="externalCardInstallments" className="text-xs font-semibold text-slate-700">
                          Parcelamento no Cartão *
                        </Label>
                        <select
                          id="externalCardInstallments"
                          value={externalPaymentInstallments}
                          onChange={(e) => setExternalPaymentInstallments(Number(e.target.value))}
                          className="mt-1 w-full h-9 rounded-md border border-emerald-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                        >
                          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                            <option key={n} value={n}>
                              {n}x de {formatCurrency(grandTotal / n)}{" "}
                              {n === 1 ? "(À vista no crédito)" : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <Label htmlFor="externalPaidAtInput" className="text-xs font-semibold text-slate-700">
                        Data em que foi pago *
                      </Label>
                      <Input
                        id="externalPaidAtInput"
                        type="date"
                        required
                        value={externalPaymentPaidAt}
                        onChange={(e) => {
                          setExternalPaymentPaidAt(e.target.value);
                          setExternalPaymentPaidAtCustom(true);
                        }}
                        className="mt-1 h-9 text-xs bg-white border-emerald-200"
                      />
                    </div>

                    <div className={externalPaymentMethod === "CREDIT_CARD" ? "" : "md:col-span-2"}>
                      <Label htmlFor="externalPaymentNotes" className="text-xs font-semibold text-slate-700">
                        Observação / Comprovante (Opcional)
                      </Label>
                      <Input
                        id="externalPaymentNotes"
                        placeholder="Ex: Pago no sistema anterior / maquininha da recepção"
                        maxLength={300}
                        value={externalPaymentNotes}
                        onChange={(e) => setExternalPaymentNotes(e.target.value)}
                        className="mt-1 h-9 text-xs bg-white border-emerald-200"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Bloco Condicional 1: Seletor de Quantidade de Parcelas no Cartão */}
              {billingMethod === "CREDIT_CARD_INSTALLMENTS" && (
                <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3 mt-3">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-indigo-600" />
                    <span className="text-xs font-bold text-indigo-900">
                      Quantidade de Vezes no Cartão de Crédito
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="cardInstallmentsSelect">
                        Selecione a quantidade de parcelas *
                      </Label>
                      <select
                        id="cardInstallmentsSelect"
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500 font-semibold text-slate-900"
                        value={creditCardInstallments}
                        onChange={(e) => setCreditCardInstallments(Number(e.target.value))}
                      >
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                          <option key={n} value={n}>
                            {n}x de {formatCurrency(grandTotal / n)} {n === 1 ? "(À vista no crédito)" : "(sem juros)"}
                          </option>
                        ))}
                      </select>
                      <span className="text-[11px] text-indigo-700 font-medium">
                        Valor total do parcelamento: {formatCurrency(grandTotal)}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 flex flex-col justify-center bg-white/80 p-3 rounded-lg border border-indigo-100">
                      <span className="font-semibold text-slate-800 mb-0.5">
                        Processamento pela Secretaria
                      </span>
                      <span>
                        Cadastre os dados do cartão abaixo para processar imediatamente no Asaas ou deixe em branco para gerar cobrança com link de pagamento.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Bloco Condicional 2: Cadastro do Cartão de Crédito pela Secretaria */}
              {(billingMethod === "CREDIT_CARD_RECURRENT" || billingMethod === "CREDIT_CARD_INSTALLMENTS") && (
                <div
                  className={`p-4 rounded-xl border space-y-4 mt-3 ${
                    billingMethod === "CREDIT_CARD_RECURRENT"
                      ? "border-emerald-300 bg-emerald-50/30"
                      : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className={`h-5 w-5 ${
                          billingMethod === "CREDIT_CARD_RECURRENT"
                            ? "text-emerald-600"
                            : "text-indigo-600"
                        }`}
                      />
                      <div>
                        <span className="text-xs font-bold text-slate-900 block">
                          {billingMethod === "CREDIT_CARD_RECURRENT"
                            ? "Cadastro do Cartão do Responsável (Débito Automático Mensal)"
                            : "Dados do Cartão de Crédito (Passar agora no balcão)"}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {billingMethod === "CREDIT_CARD_RECURRENT"
                            ? `Serão debitadas ${recurrentInstallments} parcela(s) de ${formatCurrency(
                                finalCombinedMonthlyInvoice
                              )} todo dia ${dueDay} de cada mês.`
                            : `Será processada a cobrança de ${creditCardInstallments}x de ${formatCurrency(
                                grandTotal / creditCardInstallments
                              )}.`}
                        </span>
                      </div>
                    </div>
                    {billingMethod === "CREDIT_CARD_RECURRENT" && (
                      <Badge className="bg-emerald-600 text-white font-bold text-[10px]">
                        ✓ {recurrentInstallments}x Débito Automático Asaas
                      </Badge>
                    )}
                  </div>

                  {billingMethod === "CREDIT_CARD_RECURRENT" && (
                    <div className="p-3.5 rounded-xl bg-white border border-emerald-200 grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
                      <div>
                        <Label htmlFor="recurrentInstallmentsSelect" className="text-xs font-bold text-emerald-950">
                          Quantas parcelas serão debitadas neste cartão? *
                        </Label>
                        <select
                          id="recurrentInstallmentsSelect"
                          value={recurrentInstallments}
                          onChange={(e) => setRecurrentInstallments(Number(e.target.value))}
                          className="mt-1 w-full h-9 rounded-md border border-emerald-300 bg-white px-3 text-xs font-bold text-slate-900 focus:outline-none focus:ring-1 focus:ring-emerald-600"
                        >
                          {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                            <option key={n} value={n}>
                              {n} {n === 1 ? "parcela mensal" : "parcelas mensais"} de{" "}
                              {formatCurrency(finalCombinedMonthlyInvoice)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        A cobrança mensal é lançada automaticamente na fatura do cartão sem comprometer o limite total de uma só vez, encerrando após as <strong>{recurrentInstallments} parcela(s)</strong>.
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <div className="md:col-span-2">
                      <Label htmlFor="cardHolderName">
                        Nome Impresso no Cartão {billingMethod === "CREDIT_CARD_RECURRENT" ? "*" : ""}
                      </Label>
                      <Input
                        id="cardHolderName"
                        placeholder="EX: ROBERTO S OLIVEIRA"
                        className="uppercase font-mono text-xs"
                        value={creditCard.holderName}
                        onChange={(e) =>
                          setCreditCard({ ...creditCard, holderName: e.target.value.toUpperCase() })
                        }
                        required={billingMethod === "CREDIT_CARD_RECURRENT"}
                      />
                      <span className="text-[10px] text-slate-400">
                        Exatamente como impresso no plástico
                      </span>
                    </div>

                    <div className="md:col-span-2">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="cardNumber">
                          Número do Cartão {billingMethod === "CREDIT_CARD_RECURRENT" ? "*" : ""}
                        </Label>
                        {detectCardBrand(creditCard.number) && (
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                            {detectCardBrand(creditCard.number)}
                          </span>
                        )}
                      </div>
                      <Input
                        id="cardNumber"
                        placeholder="0000 0000 0000 0000"
                        maxLength={19}
                        className="font-mono text-xs"
                        value={formatCardNumber(creditCard.number)}
                        onChange={(e) =>
                          setCreditCard({ ...creditCard, number: e.target.value })
                        }
                        required={billingMethod === "CREDIT_CARD_RECURRENT"}
                      />
                      <span className="text-[10px] text-slate-400">16 dígitos do cartão</span>
                    </div>

                    <div>
                      <Label htmlFor="cardExpMonth">Mês Validade *</Label>
                      <select
                        id="cardExpMonth"
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                        value={creditCard.expiryMonth}
                        onChange={(e) =>
                          setCreditCard({ ...creditCard, expiryMonth: e.target.value })
                        }
                      >
                        {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, "0")).map(
                          (m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="cardExpYear">Ano Validade *</Label>
                      <select
                        id="cardExpYear"
                        className="w-full h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                        value={creditCard.expiryYear}
                        onChange={(e) =>
                          setCreditCard({ ...creditCard, expiryYear: e.target.value })
                        }
                      >
                        {[2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035].map(
                          (y) => (
                            <option key={y} value={String(y)}>
                              {y}
                            </option>
                          )
                        )}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="cardCcv">Código CVV *</Label>
                      <Input
                        id="cardCcv"
                        placeholder="123"
                        maxLength={4}
                        className="font-mono text-xs"
                        value={creditCard.ccv}
                        onChange={(e) =>
                          setCreditCard({
                            ...creditCard,
                            ccv: e.target.value.replace(/\D/g, "").slice(0, 4),
                          })
                        }
                        required={billingMethod === "CREDIT_CARD_RECURRENT"}
                      />
                      <span className="text-[10px] text-slate-400">3 ou 4 dígitos no verso</span>
                    </div>

                    <div>
                      <Label htmlFor="cardPostalCode">CEP do Titular (se não estiver no endereço)</Label>
                      <Input
                        id="cardPostalCode"
                        placeholder="59075-090"
                        maxLength={9}
                        className="font-mono text-xs bg-white"
                        value={creditCard.postalCode}
                        onChange={(e) =>
                          setCreditCard({
                            ...creditCard,
                            postalCode: e.target.value,
                          })
                        }
                      />
                      <span className="text-[10px] text-slate-400">Obrigatório para antifraude do cartão</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Opção Multiturma: Boleto Unificado */}
            {!isExternalPayment && (
            <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 flex items-start gap-3">
              <input
                type="checkbox"
                id="unifyInvoices"
                checked={unifyWithExistingInvoices}
                onChange={(e) => setUnifyWithExistingInvoices(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
              <label htmlFor="unifyInvoices" className="text-xs text-slate-700 cursor-pointer">
                <span className="font-bold text-slate-900 block">
                  Unificar boletos multiturma (Se o aluno fizer mais de um cursinho)
                </span>
                Gera boletos mensais somando a mensalidade de ambas as turmas frequentadas pelo aluno, emitindo uma única cobrança com os valores discriminados para o responsável financeiro.
              </label>
            </div>
            )}

            {/* ============================================================== */}
            {/* PERSONALIZAR COBRANÇAS (PERÍODO DE MESES RESTANTES & DATAS)    */}
            {/* ============================================================== */}
            <div
              className={`rounded-xl border transition-all ${
                customScheduleEnabled
                  ? "border-indigo-300 bg-indigo-50/30 shadow-xs"
                  : "border-slate-200 bg-slate-50/60"
              }`}
            >
              <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                <label
                  htmlFor="customScheduleToggle"
                  className="flex items-start gap-3 cursor-pointer flex-1"
                >
                  <input
                    type="checkbox"
                    id="customScheduleToggle"
                    checked={customScheduleEnabled}
                    onChange={(e) => handleToggleCustomSchedule(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-slate-900 flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-600" />
                      Personalizar Cobranças (Definir mês de início, término e datas)
                    </span>
                    <span className="text-[11px] text-slate-500 block mt-0.5">
                      {customScheduleEnabled
                        ? `Cronograma personalizado ativo: ${customInstallments.length} parcela(s) configurada(s) de ${formatMonthLabel(
                            customStartMonth
                          )} até ${formatMonthLabel(customEndMonth)}.`
                        : `Padrão automático: ${durationMonths} mensalidade(s) iniciando em ${formatMonthLabel(
                            firstDate
                          )} todo dia ${String(dueDay).padStart(2, "0")}. Marque para cobrar apenas os meses restantes ou ajustar datas.`}
                    </span>
                  </div>
                </label>

                {customScheduleEnabled && (
                  <Badge className="bg-indigo-600 text-white text-[10px] font-bold">
                    {customInstallments.length} {customInstallments.length === 1 ? "mês" : "meses"} a cobrar
                  </Badge>
                )}
              </div>

              {customScheduleEnabled && (
                <div className="px-4 pb-4 pt-3 border-t border-indigo-200/70 space-y-4">
                  {/* Parâmetros do Período Personalizado */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-white p-3.5 rounded-xl border border-indigo-100">
                    <div>
                      <Label htmlFor="customStartMonth" className="text-xs font-semibold text-slate-700">
                        Mês que Inicia as Cobranças *
                      </Label>
                      <Input
                        id="customStartMonth"
                        type="month"
                        value={customStartMonth}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomStartMonth(val);
                          if (val > customEndMonth) {
                            setCustomEndMonth(val);
                            refreshCustomSchedule(val, val, dueDay);
                          } else {
                            refreshCustomSchedule(val, customEndMonth, dueDay);
                          }
                        }}
                        className="mt-1 h-9 text-xs"
                      />
                    </div>

                    <div>
                      <Label htmlFor="customEndMonth" className="text-xs font-semibold text-slate-700">
                        Mês que Termina as Cobranças *
                      </Label>
                      <Input
                        id="customEndMonth"
                        type="month"
                        min={customStartMonth}
                        value={customEndMonth}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCustomEndMonth(val);
                          refreshCustomSchedule(customStartMonth, val, dueDay);
                        }}
                        className="mt-1 h-9 text-xs"
                      />
                    </div>

                    <div>
                      <Label htmlFor="customDueDaySelect" className="text-xs font-semibold text-slate-700">
                        Dia de Vencimento Mensal *
                      </Label>
                      <select
                        id="customDueDaySelect"
                        value={dueDay}
                        onChange={(e) => {
                          const nextDay = Number(e.target.value);
                          setDueDay(nextDay);
                          refreshCustomSchedule(customStartMonth, customEndMonth, nextDay);
                        }}
                        className="mt-1 w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={d}>
                            Todo dia {String(d).padStart(2, "0")}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <Label htmlFor="customFirstExact" className="text-xs font-semibold text-slate-700">
                        1ª Parcela em Data Específica (opcional)
                      </Label>
                      <div className="flex gap-1.5 mt-1">
                        <Input
                          id="customFirstExact"
                          type="date"
                          value={customFirstExactDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setCustomFirstExactDate(val);
                            refreshCustomSchedule(
                              customStartMonth,
                              customEndMonth,
                              dueDay,
                              basePrice,
                              val
                            );
                          }}
                          className="h-9 text-xs flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            refreshCustomSchedule(
                              customStartMonth,
                              customEndMonth,
                              dueDay,
                              basePrice,
                              customFirstExactDate
                            )
                          }
                          className="h-9 px-2.5 text-xs cursor-pointer"
                          title="Regerar parcelas com esses parâmetros"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  </div>

                  {/* Prévia Editável das Parcelas */}
                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-indigo-600" />
                        Cronograma dos Meses a Cobrar (Edite data ou valor se precisar)
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const lastDate =
                            customInstallments[customInstallments.length - 1]?.dueDate || firstDate;
                          const [y, m] = lastDate.split("-").map(Number);
                          const nextMonth = new Date(y, m, 1);
                          const nextDue = `${nextMonth.getFullYear()}-${String(
                            nextMonth.getMonth() + 1
                          ).padStart(2, "0")}-${String(dueDay).padStart(2, "0")}`;
                          setCustomInstallments((prev) => [
                            ...prev,
                            { dueDate: nextDue, nominalAmount: basePrice },
                          ]);
                        }}
                        className="h-7 text-[11px] gap-1 text-indigo-700 border-indigo-200 hover:bg-indigo-50 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Adicionar Mês
                      </Button>
                    </div>

                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                      {customInstallments.map((item, idx) => {
                        const rowMat =
                          isMaterialDiluted && materialFee > 0 && idx < activeMaterialDivisor
                            ? Number((materialFee / activeMaterialDivisor).toFixed(2))
                            : 0;
                        const rowDiscount = Math.min(discountAmount, Number(item.nominalAmount || 0));
                        const rowFinal = Math.max(0, Number(item.nominalAmount || 0) - rowDiscount + rowMat);
                        const todayIso = new Date().toISOString().split("T")[0];
                        const isPastDate = item.dueDate < todayIso;

                        return (
                          <div
                            key={`custom-inst-${idx}`}
                            className="px-3.5 py-2 grid grid-cols-12 gap-2 items-center text-xs hover:bg-slate-50/70"
                          >
                            <div className="col-span-2 sm:col-span-2 font-mono font-bold text-slate-600">
                              {String(idx + 1).padStart(2, "0")}/{String(customInstallments.length).padStart(2, "0")}
                              <span className="block text-[10px] font-sans font-normal text-slate-400">
                                {formatMonthLabel(item.dueDate)}
                              </span>
                            </div>

                            <div className="col-span-5 sm:col-span-4">
                              <Input
                                type="date"
                                value={item.dueDate}
                                onChange={(e) => {
                                  const next = [...customInstallments];
                                  next[idx] = { ...next[idx], dueDate: e.target.value };
                                  setCustomInstallments(next);
                                }}
                                className={`h-8 text-xs ${
                                  isPastDate ? "border-amber-300 bg-amber-50/40" : ""
                                }`}
                              />
                            </div>

                            <div className="col-span-4 sm:col-span-3">
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
                                  R$
                                </span>
                                <Input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.nominalAmount}
                                  onChange={(e) => {
                                    const next = [...customInstallments];
                                    next[idx] = {
                                      ...next[idx],
                                      nominalAmount: Number(e.target.value),
                                    };
                                    setCustomInstallments(next);
                                  }}
                                  className="h-8 pl-7 text-xs font-semibold"
                                />
                              </div>
                            </div>

                            <div className="hidden sm:block sm:col-span-2 text-right">
                              <span className="font-bold text-emerald-700 block">
                                {formatCurrency(rowFinal)}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {rowDiscount > 0 ? "c/ desc." : "integral"}
                                {rowMat > 0 ? " + mat." : ""}
                              </span>
                            </div>

                            <div className="col-span-1 text-right">
                              {customInstallments.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCustomInstallments((prev) =>
                                      prev.filter((_, i) => i !== idx)
                                    )
                                  }
                                  className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="Remover esta parcela"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Simulação Consolidada do Contrato */}
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-2 md:grid-cols-5 gap-3">
              <div>
                <p className="text-xs text-slate-500 font-medium">Mensalidade Cursinho:</p>
                <p className="text-sm font-bold text-slate-900">
                  {formatCurrency(finalPrice)}
                </p>
                <span className="text-[10px] text-slate-400">
                  {discountAmount > 0
                    ? `Até dia ${dueDay} (Normal: ${formatCurrency(basePrice)})`
                    : `(${durationMonths} parcelas)`}
                </span>
              </div>

              <div>
                <p className="text-xs text-slate-500 font-medium">Desconto de Pontualidade:</p>
                <Badge variant={discountAmount > 0 ? "success" : "secondary"}>
                  {discountAmount > 0
                    ? `-${formatCurrency(discountAmount)} (${effectiveDiscountPercent}%)`
                    : "Sem desconto"}
                </Badge>
                <span className="text-[10px] text-slate-400 block mt-0.5">
                  {discountAmount > 0 ? `Válido até o dia ${dueDay}` : "Valor integral"}
                </span>
              </div>

              <div>
                <p className="text-xs text-slate-500 font-medium">Taxa de Material:</p>
                <p className="text-sm font-bold text-amber-700">
                  {formatCurrency(materialFee)}
                </p>
                <span className="text-[10px] text-slate-500">
                  {materialFee <= 0
                    ? "Sem taxa"
                    : isMaterialDiluted
                    ? `Diluído ${activeMaterialDivisor}x (+${formatCurrency(monthlyMaterial)}/mês)`
                    : "À vista no cursinho"}
                </span>
              </div>

              <div>
                <p className="text-xs text-slate-500 font-medium">
                  {billingMethod === "EXTERNAL_PAYMENT"
                    ? "Situação Financeira:"
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? "Parcela no Cartão:"
                    : billingMethod === "CREDIT_CARD_RECURRENT"
                    ? "Débito Mensal:"
                    : "Boleto Mensal:"}
                </p>
                <p
                  className={`text-base font-extrabold ${
                    billingMethod === "EXTERNAL_PAYMENT" ? "text-emerald-600" : "text-indigo-600"
                  }`}
                >
                  {billingMethod === "EXTERNAL_PAYMENT"
                    ? "Quitado Externamente"
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? `${creditCardInstallments}x de ${formatCurrency(grandTotal / creditCardInstallments)}`
                    : formatCurrency(finalCombinedMonthlyInvoice)}
                </p>
                <span
                  className={`text-[10px] font-medium ${
                    billingMethod === "EXTERNAL_PAYMENT" ? "text-emerald-700" : "text-indigo-600"
                  }`}
                >
                  {billingMethod === "EXTERNAL_PAYMENT"
                    ? getExternalPaymentLabel()
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? "Cartão de Crédito"
                    : billingMethod === "CREDIT_CARD_RECURRENT"
                    ? "Débito Automático Asaas"
                    : discountAmount > 0
                    ? `Até dia ${dueDay} (Após: ${formatCurrency(basePrice + monthlyMaterial)})`
                    : monthlyMaterial > 0
                    ? "Curso + Material"
                    : "Mensalidade Integral"}
                </span>
              </div>

              <div>
                <p className="text-xs text-slate-500 font-medium">Total do Contrato:</p>
                <p className="text-base font-extrabold text-slate-900">
                  {formatCurrency(grandTotal)}
                </p>
                <span className="text-[10px] text-slate-500">
                  {billingMethod === "EXTERNAL_PAYMENT"
                    ? `${totalContractMonths} mês(es) registrado(s) como pago`
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? `${creditCardInstallments} parcelas no cartão`
                    : billingMethod === "CREDIT_CARD_RECURRENT"
                    ? `${totalContractMonths} parcelas recorrentes`
                    : customScheduleEnabled
                    ? `${totalContractMonths} meses personalizados`
                    : `${durationMonths} meses totais`}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Feedback de erro próximo ao botão de envio para não passar despercebido */}
        {feedback?.type === "error" && (
          <div className="p-4 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-rose-600 flex-shrink-0" />
            <p className="text-sm font-medium">{feedback.text}</p>
          </div>
        )}

        {/* Botão de Envio */}
        <div className="flex justify-end gap-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.back()}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={handleRequestSubmit}
            className={`gap-2 px-8 ${
              isExternalPayment ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""
            }`}
            disabled={isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {isExternalPayment
                  ? "Registrando Matrícula & Criando Conta do Responsável..."
                  : "Criando Matrícula & Gerando Cobranças..."}
              </>
            ) : (
              <>
                {isExternalPayment ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <UserCheck className="h-4 w-4" />
                )}
                {isExternalPayment
                  ? "Registrar Matrícula (Pagamento Externo)"
                  : "Finalizar Matrícula & Cobrar"}
              </>
            )}
          </Button>
        </div>
      </form>

      {/* MODAL DE CONFIRMAÇÃO ANTES DE FINALIZAR MATRÍCULA */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 space-y-5">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900">
                <ShieldCheck className="h-5 w-5 text-indigo-600" />
                <h3 className="text-lg font-bold">Confirmar Finalização da Matrícula</h3>
              </div>
              <p className="text-xs text-slate-500">
                Revise os principais dados abaixo antes de gravar a matrícula no sistema.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Aluno:</span>
                <strong className="text-slate-900 text-right">{student.fullName}</strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Responsável:</span>
                <strong className="text-slate-900 text-right">
                  {isSelfResponsible ? `${student.fullName} (Próprio Aluno)` : guardian.fullName}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Turma(s):</span>
                <strong className="text-slate-900 text-right">
                  {selectedClassesList
                    .map((item) => availableClasses.find((c) => c.id === item.classId)?.name)
                    .filter(Boolean)
                    .join(" + ")}
                </strong>
              </div>
              <div className="flex justify-between gap-3 pt-2 border-t border-slate-200">
                <span className="text-slate-500">Modalidade:</span>
                <strong
                  className={
                    isExternalPayment ? "text-emerald-700 text-right" : "text-indigo-700 text-right"
                  }
                >
                  {isExternalPayment
                    ? `Pagamento Externo — ${getExternalPaymentLabel()} (Sem cobrança Asaas)`
                    : billingMethod === "CREDIT_CARD_INSTALLMENTS"
                    ? `Cartão de Crédito (${creditCardInstallments}x)`
                    : billingMethod === "CREDIT_CARD_RECURRENT"
                    ? `Cartão Recorrente (${totalContractMonths}x)`
                    : `Carnê Boleto & PIX (${totalContractMonths}x)`}
                </strong>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-slate-500">Total do Contrato:</span>
                <strong className="text-slate-900 text-sm">{formatCurrency(grandTotal)}</strong>
              </div>
              {materialFee > 0 && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Taxa de Material:</span>
                  <span className="font-semibold text-amber-800">
                    {formatCurrency(materialFee)} ({isMaterialDiluted ? "diluído" : "à vista"})
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowConfirmModal(false)}
                disabled={isPending}
              >
                Voltar e Revisar
              </Button>
              <Button
                type="button"
                onClick={executeSubmit}
                disabled={isPending}
                className={`gap-2 ${
                  isExternalPayment ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {isExternalPayment
                  ? "Confirmar Registro Externo"
                  : "Sim, Confirmar e Finalizar"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MULTI-CANAL (PIX OU MAQUININHA SMARTPOS) */}
      {feeChargeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200 space-y-6">
            <div className="text-center space-y-2">
              <h3 className="text-xl font-bold text-slate-900">
                Matrícula {feeChargeModal.enrollmentNumber} Registrada!
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Escolha como deseja receber a taxa de matrícula de{" "}
                <strong className="text-slate-900">{formatCurrency(feeChargeModal.amount)}</strong>:
              </p>
            </div>

            {/* SELETOR DE ABA: PIX vs MAQUININHA */}
            <div className="flex rounded-lg bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPaymentTab("PIX")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                  paymentTab === "PIX"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                PIX Instantâneo
              </button>
              <button
                type="button"
                onClick={() => setPaymentTab("POS")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center justify-center gap-1.5 ${
                  paymentTab === "POS"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <CreditCard className="h-3.5 w-3.5 text-indigo-600" />
                Maquininha de Cartão
              </button>
            </div>

            {/* CONTEÚDO DA ABA PIX */}
            {paymentTab === "PIX" && (
              <div className="space-y-4">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-col items-center gap-3">
                  <div className="p-2 bg-white rounded-lg shadow-sm border border-slate-200">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={feeChargeModal.pixQrCodeUrl}
                      alt="QR Code PIX da Matrícula"
                      className="w-44 h-44 rounded"
                    />
                  </div>

                  <div className="w-full space-y-1">
                    <Label className="text-xs text-slate-500">Código PIX Copia e Cola:</Label>
                    <div className="flex gap-2">
                      <Input
                        readOnly
                        value={feeChargeModal.pixCopiaECola}
                        className="font-mono text-xs bg-white select-all h-8"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={handleCopyPix}
                        className="gap-1.5 text-xs h-8 flex-shrink-0"
                      >
                        {copiedPix ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                            Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copiar
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={handleConfirmFeePayment}
                  disabled={simulatingPayment}
                  className="w-full bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-medium"
                >
                  {simulatingPayment ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Registrando Baixa...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Confirmar Pagamento PIX Recebido
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* CONTEÚDO DA ABA MAQUININHA SMARTPOS */}
            {paymentTab === "POS" && (
              <div className="space-y-4">
                {posStep === "CONFIG" && (
                  <div className="space-y-3 p-4 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs">Modalidade</Label>
                        <select
                          className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:ring-1 focus:ring-indigo-500 mt-1"
                          value={posType}
                          onChange={(e) => setPosType(e.target.value as any)}
                        >
                          <option value="credit_card">Crédito</option>
                          <option value="debit_card">Débito</option>
                        </select>
                      </div>

                      <div>
                        <Label className="text-xs">Parcelamento</Label>
                        <select
                          className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-xs focus:ring-1 focus:ring-indigo-500 mt-1"
                          disabled={posType === "debit_card"}
                          value={posInstallments}
                          onChange={(e) => setPosInstallments(Number(e.target.value))}
                        >
                          <option value={1}>1x à vista</option>
                          <option value={2}>2x sem juros</option>
                          <option value={3}>3x sem juros</option>
                        </select>
                      </div>
                    </div>

                    <Button
                      type="button"
                      onClick={() => setPosStep("WAITING")}
                      className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2 text-xs mt-2"
                    >
                      <Wifi className="h-4 w-4" />
                      Disparar para a Maquininha Balcão
                    </Button>
                  </div>
                )}

                {posStep === "WAITING" && (
                  <div className="p-6 bg-slate-50 rounded-xl border border-slate-200 text-center space-y-4">
                    <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
                      <div className="absolute inset-0 rounded-full bg-indigo-100 animate-ping opacity-75" />
                      <div className="relative h-12 w-12 rounded-full bg-indigo-600 text-white flex items-center justify-center shadow">
                        <Smartphone className="h-6 w-6" />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="font-bold text-sm text-slate-900">
                        Aguardando Cartão na Maquininha...
                      </p>
                      <p className="text-xs text-slate-500">
                        Peça para o cliente inserir o cartão de {posType === "credit_card" ? "crédito" : "débito"} e digitar a senha.
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleApproveOnPos("VISA")}
                      disabled={simulatingPayment}
                      className="w-full text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
                    >
                      {simulatingPayment ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Aprovando...
                        </>
                      ) : (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          Simular Cartão Aprovado (VISA)
                        </>
                      )}
                    </Button>
                  </div>
                )}

                {posStep === "APPROVED" && (
                  <div className="p-6 bg-emerald-50 rounded-xl border border-emerald-200 text-center space-y-2 animate-in zoom-in-95">
                    <ShieldCheck className="h-10 w-10 text-emerald-600 mx-auto" />
                    <h4 className="font-bold text-emerald-800 text-base">Cartão Aprovado!</h4>
                    <p className="text-xs text-emerald-700">
                      NSU: {posResult?.nsu} | Bandeira: {posResult?.cardBrand}
                    </p>
                    <p className="text-[11px] text-slate-400 pt-1">
                      Matrícula confirmada com sucesso!
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Aviso de Confirmação e Acesso por E-mail */}
            <div className="p-3 bg-emerald-50/90 rounded-xl border border-emerald-200 flex items-start gap-2.5 text-left">
              <Mail className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
              <div className="text-xs text-emerald-900 leading-snug">
                <span className="font-bold block">E-mail de Confirmação & Acesso Enviado!</span>
                O responsável recebeu a confirmação da matrícula, login e senha provisória no e-mail para acessar o portal e consultar os boletos.
              </div>
            </div>

            {/* BOTÕES PARA IMPRIMIR FOLHA DO PAI E COMPROVANTE DIRETO */}
            <div className="pt-2 border-t border-slate-100 space-y-2">
              <Button
                type="button"
                onClick={() => {
                  setFeeChargeModal(null);
                  setShowGuardianAccessModal(true);
                }}
                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2 font-medium"
              >
                <KeyRound className="h-4 w-4" />
                Imprimir Folha de Acesso do Responsável (A4)
              </Button>

              <Button
                type="button"
                onClick={() => {
                  setFeeChargeModal(null);
                  setShowReceiptModal(true);
                }}
                variant="outline"
                className="w-full border-slate-300 text-slate-800 hover:bg-slate-50 gap-2 font-medium"
              >
                <Printer className="h-4 w-4 text-slate-600" />
                Imprimir Comprovante de Matrícula (A4)
              </Button>

              {(createdEnrollmentId || feeChargeModal?.enrollmentId) && (
                <Link
                  href={`/academic/enrollments/${createdEnrollmentId || feeChargeModal?.enrollmentId}/carne`}
                  target="_blank"
                  className="w-full block"
                >
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-indigo-200 text-indigo-700 hover:bg-indigo-50 gap-2 font-medium"
                  >
                    <BookOpen className="h-4 w-4 text-indigo-600" />
                    Imprimir Carnê de Mensalidades (A4)
                  </Button>
                </Link>
              )}

              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setFeeChargeModal(null);
                  router.push("/financial/invoices");
                }}
                className="w-full text-xs text-slate-500"
              >
                Pagar Mais Tarde (Acessar Faturas)
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL IMPRIMÍVEL DA FOLHA DE ACESSO DO RESPONSÁVEL */}
      {showGuardianAccessModal && createdGuardianAccessData && (
        <GuardianAccessSheet
          data={createdGuardianAccessData}
          isModal={true}
          onClose={() => {
            setShowGuardianAccessModal(false);
            setShowReceiptModal(true);
          }}
        />
      )}

      {/* MODAL IMPRIMÍVEL DO COMPROVANTE DE MATRÍCULA */}
      {showReceiptModal && createdReceiptData && (
        <EnrollmentReceipt
          data={createdReceiptData}
          isModal={true}
          onClose={() => {
            setShowReceiptModal(false);
            router.push("/academic/students");
          }}
        />
      )}
    </>
  );
}
