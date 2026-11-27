import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type PublicCompany = {
  id: string;
  name: string;
  slug: string;
  logo_url: string | null;
  segment: string | null;
  whatsapp: string | null;
  google_reviews_url: string | null;
  initial_review_question: string | null;
};

const contactSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(120),
  whatsapp: z.string().trim().regex(/^\(\d{2}\) \d \d{4}-\d{4}$/, "Informe um WhatsApp válido com DDD"),
});

const privateContactSchema = z.object({
  name: z.string().trim().max(120),
  whatsapp: z.string().trim().refine((value) => !value || /^\(\d{2}\) \d \d{4}-\d{4}$/.test(value), "Informe um WhatsApp válido com DDD"),
});

const sanitizePhone = (value: string) => value.replace(/\D/g, "");

const formatPhone = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  const area = digits.slice(0, 2);
  const mobileDigit = digits.slice(2, 3);
  const first = digits.slice(3, 7);
  const second = digits.slice(7, 11);

  if (digits.length <= 2) return area ? `(${area}` : "";
  if (digits.length <= 3) return `(${area}) ${mobileDigit}`;
  if (!second) return `(${area}) ${mobileDigit} ${first}`;
  return `(${area}) ${mobileDigit} ${first}-${second}`;
};

type ExperienceRating = "loved" | "ok" | "improve";

const experienceLabel: Record<ExperienceRating, string> = {
  loved: "Adorei",
  ok: "Foi ok",
  improve: "Não gostei",
};

const reactionOptions = [
  { label: experienceLabel.loved, icon: "❤", value: "loved" as const, className: "reaction-loved" },
  { label: experienceLabel.ok, icon: "✓", value: "ok" as const, className: "reaction-ok" },
  { label: experienceLabel.improve, icon: "✦", value: "improve" as const, className: "reaction-improve" },
];

const PublicReview = () => {
  const { slug = "" } = useParams();
  const [company, setCompany] = useState<PublicCompany | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [experienceRating, setExperienceRating] = useState<ExperienceRating | null>(null);
  const [step, setStep] = useState<"experience" | "private" | "contact" | "thanks" | "google" | "budget" | "contactSaved" | "done">("experience");
  const [responseId, setResponseId] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [wantsGoogle, setWantsGoogle] = useState(false);
  const [contactSaved, setContactSaved] = useState(false);
  const experienceAdvanceTimer = useRef<number | null>(null);

  const isLoved = experienceRating === "loved";
  const flowOrder = isLoved ? ["experience", "thanks", "budget", "contactSaved", "google", "done"] : ["experience", "private", "contact", "done"];
  const currentStepIndex = Math.max(0, flowOrder.indexOf(step));
  const progress = useMemo(() => {
    return Math.max(18, ((currentStepIndex + 1) / flowOrder.length) * 100);
  }, [isLoved, step]);

  const resetFlow = () => {
    if (experienceAdvanceTimer.current) window.clearTimeout(experienceAdvanceTimer.current);
    setExperienceRating(null);
    setStep("experience");
    setResponseId(null);
    setComment("");
    setName("");
    setWhatsapp("");
    setWantsGoogle(false);
    setContactSaved(false);
  };

  useEffect(() => {
    let active = true;
    const loadCompany = async () => {
      setLoading(true);
      const { data, error } = await (supabase as any).rpc("get_public_company", { _slug: slug });
      if (!active) return;
      if (error) toast.error("Não foi possível carregar esta empresa.");
      setCompany(data?.[0] ?? null);
      setLoading(false);
    };
    loadCompany();
    return () => {
      active = false;
    };
  }, [slug]);

  const submitExperience = async (options?: { redirected?: boolean; google?: boolean }) => {
    if (!experienceRating) return null;
    setSubmitting(true);
    const { data, error } = await (supabase as any).rpc("submit_experience_response", {
      _company_slug: slug,
      _experience_rating: experienceRating,
      _comment: comment,
      _name: name.trim(),
      _whatsapp: sanitizePhone(whatsapp),
      _wants_google_review: options?.google ?? wantsGoogle,
      _redirected_to_google: options?.redirected ?? false,
    });
    setSubmitting(false);
    if (error) {
      toast.error(error.message || "Não foi possível enviar sua resposta.");
      return null;
    }
    setResponseId(data);
    return data as string;
  };

  // Grava a resposta imediatamente, para não perder registros se a pessoa abandonar o fluxo.
  const createInitialResponse = async (value: ExperienceRating) => {
    const { data, error } = await (supabase as any).rpc("submit_experience_response", {
      _company_slug: slug,
      _experience_rating: value,
      _comment: null,
      _name: null,
      _whatsapp: null,
      _wants_google_review: false,
      _redirected_to_google: false,
    });
    if (error) return null;
    setResponseId(data as string);
    return data as string;
  };

  const saveDetails = async (id: string) => {
    if (!comment.trim() && !name.trim() && !sanitizePhone(whatsapp)) return true;
    const { error } = await (supabase as any).rpc("update_experience_response_details", {
      _response_id: id,
      _company_slug: slug,
      _comment: comment,
      _name: name.trim(),
      _whatsapp: sanitizePhone(whatsapp),
    });
    if (error) {
      toast.error(error.message || "Não foi possível salvar sua resposta.");
      return false;
    }
    return true;
  };

  const handleExperience = (value: ExperienceRating) => {
    if (experienceAdvanceTimer.current) window.clearTimeout(experienceAdvanceTimer.current);
    setExperienceRating(value);
    setWantsGoogle(false);
    void createInitialResponse(value);
    experienceAdvanceTimer.current = window.setTimeout(() => {
      setStep(value === "loved" ? "thanks" : "private");
    }, 180);
  };

  const handlePrivateSubmit = async () => {
    const parsed = privateContactSchema.safeParse({ name, whatsapp });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || "Confira seus dados.");
      return;
    }
    setSubmitting(true);
    const id = responseId ?? (await submitExperience());
    const ok = id ? await saveDetails(id) : false;
    setSubmitting(false);
    if (ok) setStep("done");
  };

  const handleThanksContinue = async () => {
    const id = responseId ?? (await createInitialResponse("loved"));
    if (id) await saveDetails(id);
    setStep("budget");
  };

  // Abre a aba de forma síncrona (no gesto do clique) para não ser bloqueada em celulares.
  const openGoogleTab = (url: string) => {
    // Sem "noopener" aqui: com ele o navegador devolve null e não conseguimos redirecionar a aba.
    const tab = window.open("about:blank", "_blank");
    if (tab) {
      try { tab.opener = null; } catch { /* ignore */ }
      return (done: boolean) => { if (done) tab.location.href = url; else tab.close(); };
    }
    return (done: boolean) => { if (done) window.location.href = url; };
  };

  const handleGoogleContinue = async () => {
    const finishTab = company?.google_reviews_url ? openGoogleTab(company.google_reviews_url) : null;
    const experienceId = responseId ?? (await submitExperience({ google: true, redirected: false }));
    if (!experienceId) {
      finishTab?.(false);
      return;
    }
    if (company?.google_reviews_url) {
      setSubmitting(true);
      const { error } = await (supabase as any).rpc("mark_experience_google_review_intent", { _response_id: experienceId, _company_slug: slug });
      setSubmitting(false);
      if (error) {
        finishTab?.(false);
        toast.error(error.message || "Não foi possível registrar sua escolha.");
        return;
      }
      setWantsGoogle(true);
      finishTab?.(true);
    }
    setStep("done");
  };

  const handleFinalGoogleReview = async () => {
    if (!responseId || !company?.google_reviews_url) return;
    const finishTab = openGoogleTab(company.google_reviews_url);
    setSubmitting(true);
    const { error } = await (supabase as any).rpc("mark_experience_google_review_intent", { _response_id: responseId, _company_slug: slug });
    setSubmitting(false);
    if (error) {
      finishTab(false);
      toast.error(error.message || "Não foi possível registrar sua escolha.");
      return;
    }
    finishTab(true);
  };


  const submitBudget = async () => {
    const parsed = contactSchema.safeParse({ name, whatsapp });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message || "Confira seus dados.");
      return;
    }
    const experienceId = responseId ?? (await submitExperience({ google: false, redirected: false }));
    if (!experienceId) return;
    setSubmitting(true);
    const { error } = await (supabase as any).rpc("submit_budget_request", {
      _company_slug: slug,
      _name: parsed.data.name,
      _whatsapp: sanitizePhone(parsed.data.whatsapp),
      _interest: "outro",
      _experience_rating: experienceRating,
      _experience_response_id: experienceId,
    });
    setSubmitting(false);
    if (error) {
      toast.error(error.message || "Não foi possível enviar o pedido.");
      return;
    }
    setContactSaved(true);
    setStep("contactSaved");
  };

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-5">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
      </main>
    );
  }

  if (!company) {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-5 text-center">
        <div className="max-w-sm space-y-3 rounded-lg bg-card p-6 shadow-soft">
          <h1 className="text-2xl font-bold">Empresa não encontrada.</h1>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-5 tap-highlight-none">
      <div className="mx-auto flex min-h-[calc(100vh-2.5rem)] max-w-md flex-col">
        <header className="mb-5 flex items-center gap-3">
          {company.logo_url ? (
            <img src={company.logo_url} alt={`Logo ${company.name}`} className="h-12 w-12 rounded-lg object-cover" />
          ) : (
            <div className="grid h-12 w-12 place-items-center rounded-lg bg-primary text-primary-foreground font-bold">
              {company.name.slice(0, 1)}
            </div>
          )}
          <div>
            <p className="font-bold leading-tight">{company.name}</p>
            <p className="text-sm text-muted-foreground">Resposta rápida e segura</p>
          </div>
        </header>

        <div className="mb-5 space-y-2">
          <div className="flex items-center justify-between px-1 text-xs font-bold text-muted-foreground">
            {flowOrder.slice(0, -1).map((item, index) => (
              <span key={item} className={index <= currentStepIndex ? "text-primary" : undefined}>
                {index + 1}
              </span>
            ))}
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <section className="flex flex-1 flex-col justify-center rounded-lg bg-card p-5 shadow-soft animate-soft-rise">
          {step === "experience" && (
            <div className="mx-auto w-full max-w-sm space-y-8 py-4 text-center">
              <div className="space-y-3">
                <h1 className="text-3xl font-bold leading-tight">{company.initial_review_question}</h1>
              </div>
              <div className="space-y-3">
                {reactionOptions.map((option) => {
                  const selected = experienceRating === option.value;
                  return (
                  <button
                    key={option.label}
                    type="button"
                    onClick={() => handleExperience(option.value)}
                    className={`reaction-choice ${option.className} ${selected ? "reaction-choice-selected" : ""}`}
                  >
                    <span className="reaction-icon text-xl" aria-hidden="true">{option.icon}</span>
                    <span>{option.label}</span>
                  </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === "private" && (
            <div className="space-y-5">
              <span className="text-4xl" aria-hidden="true">✍</span>
              <h1 className="text-2xl font-bold leading-tight">Obrigado pela sinceridade. O que mais te incomodou e/ou poderia ter sido melhor?</h1>
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1200} rows={5} placeholder="Queremos te ouvir. Escreva aqui sua sugestão." className="min-h-32 rounded-lg text-base" />
              <p className="text-sm text-muted-foreground">Fique tranquilo(a). Essa resposta será enviada de forma privada para o dono da empresa como sugestão de melhoria.</p>
              <Button variant="hero" size="touch" className="w-full" onClick={() => setStep("contact")}>Continuar</Button>
            </div>
          )}

          {step === "contact" && (
            <div className="space-y-5">
              <span className="text-4xl" aria-hidden="true">💬</span>
              <h1 className="text-2xl font-bold leading-tight">Se preferir, podemos te chamar no WhatsApp para entender melhor sua experiência.</h1>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (opcional)" className="h-14 rounded-lg text-base" />
              <Input value={whatsapp} onChange={(e) => setWhatsapp(formatPhone(e.target.value))} inputMode="tel" maxLength={16} placeholder="WhatsApp (opcional)" className="h-14 rounded-lg text-base" />
              <Button variant="hero" size="touch" className="w-full" onClick={handlePrivateSubmit} disabled={submitting}>
                {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />} Enviar feedback
              </Button>
            </div>
          )}

          {step === "thanks" && (
            <div className="space-y-5 text-center">
              <span className="block text-5xl" aria-hidden="true">🎉</span>
              <h1 className="text-2xl font-bold leading-tight">Ficamos muito felizes que você tenha gostado! 😊</h1>
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1200} rows={4} placeholder="O que mais você gostou?" className="min-h-28 rounded-lg text-left text-base" />
              <Button variant="hero" size="touch" className="w-full" onClick={handleThanksContinue}>Continuar</Button>
            </div>
          )}

          {step === "google" && (
            <div className="space-y-5 text-center">
              <span className="block text-4xl" aria-hidden="true">↗</span>
              <h1 className="text-2xl font-bold leading-tight">Quer ajudar outras pessoas a escolherem com mais confiança no Google?</h1>
              <p className="text-sm font-bold text-muted-foreground">Leva menos de 1 minuto.</p>
              <Button variant="hero" size="touch" className="w-full" onClick={handleGoogleContinue} disabled={submitting}>
                {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />} Avaliar no Google
              </Button>
              <Button variant="quiet" size="touch" className="w-full" onClick={() => { setWantsGoogle(false); setStep("done"); }} disabled={submitting}>
                Agora não
              </Button>
            </div>
          )}

          {step === "contactSaved" && (
            <div className="space-y-5 text-center">
              <span className="block text-5xl text-success" aria-hidden="true">✓</span>
              <h1 className="text-2xl font-bold leading-tight">Perfeito! Já recebemos seu contato 😊</h1>
              <p className="text-base text-muted-foreground">Iremos te chamar pelo WhatsApp em breve</p>
              <Button variant="hero" size="touch" className="w-full" onClick={() => setStep("google")}>
                Continuar
              </Button>
            </div>
          )}

          {step === "budget" && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h1 className="text-2xl font-bold leading-tight text-foreground">Receba nosso contato para orçamento</h1>
                <p className="text-sm text-muted-foreground">Preencha apenas se você quiser que nossa equipe entre em contato para entender seu evento e enviar informações ou orçamento.</p>
              </div>
              <div className="space-y-3">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Seu nome" className="h-14 rounded-lg text-base" />
                <Input value={whatsapp} onChange={(e) => setWhatsapp(formatPhone(e.target.value))} inputMode="tel" maxLength={16} placeholder="Seu WhatsApp com DDD" className="h-14 rounded-lg text-base" />
              </div>
              <div className="space-y-2">
                <Button variant="hero" size="touch" className="w-full rounded-lg" onClick={submitBudget} disabled={submitting}>
                  {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />} Quero receber contato e orçamento
                </Button>
                <Button variant="quiet" size="touch" className="w-full rounded-lg shadow-none" onClick={() => setStep("google")} disabled={submitting}>
                  Não estou planejando evento
                </Button>
              </div>
            </div>
          )}

          {step === "done" && (
            <div className="space-y-6 text-center">
              <span className="block text-6xl text-success" aria-hidden="true">✓</span>
              <h1 className="text-3xl font-bold leading-tight">{isLoved ? "Muito obrigado pela sua avaliação!" : "Obrigado pelo feedback. Sua opinião ajuda a empresa a melhorar."}</h1>
              {!isLoved && company.google_reviews_url && (
                <div className="space-y-4 text-left">
                  <label className="flex items-start gap-3 rounded-lg bg-muted p-4 text-sm">
                    <Checkbox checked={wantsGoogle} onCheckedChange={(v) => setWantsGoogle(Boolean(v))} />
                    <span>Deixar minha avaliação no Google</span>
                  </label>
                  {wantsGoogle && (
                    <Button variant="hero" size="touch" className="w-full" onClick={handleFinalGoogleReview} disabled={submitting}>
                      {submitting && <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground/40 border-t-primary-foreground" />} Continuar para o Google
                    </Button>
                  )}
                </div>
              )}
              {isLoved && wantsGoogle && company.google_reviews_url && (
                <Button asChild variant="hero" size="touch" className="w-full">
                  <a href={company.google_reviews_url} target="_blank" rel="noreferrer">Avaliar no Google</a>
                </Button>
              )}
              <Button variant="quiet" size="touch" className="w-full" onClick={resetFlow}>
                Enviar nova resposta
              </Button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};

export default PublicReview;
