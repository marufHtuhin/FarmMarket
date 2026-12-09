import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { authApi } from "../services/api";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { apiErrorMessage, apiStatus } from "../utils/format";
import { Card, Button } from "../components/ui/core";
import { Field, Input } from "../components/ui/fields";

export function ForgotPasswordPage() {
  const { t } = useLang();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);

  const sendMutation = useMutation({
    mutationFn: () => authApi.forgotPassword(email),
    onSuccess: (res) => {
      setSent(true);
      if (res.reset_code) setDevCode(res.reset_code);
      toast(t("resetSent"), "success");
    },
    onError: (e) => {
      if (apiStatus(e) === 404) toast(t("errorGeneric"), "error");
      else toast(apiErrorMessage(e, t), "error");
    },
  });

  const verifyMutation = useMutation({
    mutationFn: () => authApi.verifyResetOtp(email, otp),
    onSuccess: (res) => {
      navigate("/reset-password", { state: { resetToken: res.reset_token }, replace: true });
    },
    onError: (e) => {
      if (apiStatus(e) === 429) toast(apiErrorMessage(e, t), "error");
      else toast(t("invalidOtp"), "error");
    },
  });

  const otpValid = /^\d{6}$/.test(otp);

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="p-6 sm:p-8">
        <h1 className="font-display text-2xl font-extrabold text-forest dark:text-paper">{t("forgotPassword")}</h1>
        <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("forgotSubtitle")}</p>
        {!sent ? (
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (email) sendMutation.mutate();
            }}
          >
            <Field label={t("email")} required>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Button type="submit" loading={sendMutation.isPending} className="w-full" size="lg">
              {t("sendOtpCode")}
            </Button>
          </form>
        ) : (
          <div className="mt-6 space-y-4">
            <div className="rounded-2xl bg-mint px-4 py-3 text-sm font-semibold text-forest">{t("resetSent")}</div>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (otpValid) verifyMutation.mutate();
              }}
            >
              <Field label={t("enterOtpCode")} required hint={t("otpHint")}>
                <Input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  required
                />
              </Field>
              <Button type="submit" loading={verifyMutation.isPending} disabled={!otpValid} className="w-full" size="lg">
                {t("verifyOtp")}
              </Button>
            </form>
            {devCode && (
              <div className="rounded-2xl border border-dashed border-line bg-cream px-4 py-3 text-[13px] text-muted">
                <p className="font-bold text-ink dark:text-paper">শুধু ডেভেলপমেন্টের জন্য — এপিআই থেকে পাওয়া ওটিপি:</p>
                <p className="mt-1 font-mono text-lg font-bold tracking-widest text-ink dark:text-paper">{devCode}</p>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                className="font-bold text-ghorange hover:underline disabled:opacity-50"
                disabled={sendMutation.isPending}
                onClick={() => sendMutation.mutate()}
              >
                {t("resendOtp")}
              </button>
              <Link to="/login" className="font-bold text-ghorange hover:underline">
                {t("backToLogin")}
              </Link>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
