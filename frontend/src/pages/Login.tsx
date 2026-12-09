import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth, roleHome } from "../contexts/AuthContext";
import { useLang } from "../i18n/LanguageContext";
import { useToast } from "../contexts/ToastContext";
import { loginSchema, type LoginForm } from "../utils/validation";
import { apiErrorMessage } from "../utils/format";
import { getAccessToken } from "../services/api";
import { displayUserName } from "../utils/roles";
import { Card, Button } from "../components/ui/core";
import { Field, Input, PasswordInput } from "../components/ui/fields";

export function LoginPage() {
  const { t } = useLang();
  const { login, user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const expired = params.get("expired") === "1";
  const from = (location.state as { from?: string } | null)?.from;

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (data: LoginForm) => {
    setSubmitting(true);
    // Read BEFORE login: AuthContext.login overwrites this key with the
    // account now signing in, and the comparison needs the PREVIOUS one.
    const lastEmail = localStorage.getItem("fm_last_email");
    try {
      const user = await login(data.email, data.password);
      // v7.24: a stored name that IS the role word ("Transporter",
      // "Admin") must not leak Latin into the toast — the role label
      // renders instead; real names pass through untouched.
      toast(`${t("welcomeBack")}, ${displayUserName(user.name, user.role, t)}`, "success");
      // D13 (SQA, 4 Dec): `from` is honoured only for the SAME user who
      // was logged in before. A role switch (farmer -> transporter) must
      // land on the new role's dashboard — transporter login was landing
      // on /matches because `from` survived the account change.
      navigate(lastEmail === data.email && from ? from : roleHome(user.role), { replace: true });
    } catch (e) {
      toast(apiErrorMessage(e, t), "error");
    } finally {
      setSubmitting(false);
    }
  };

  // v7.22 (SQA, 5 Dec): a signed-in user visiting /login got the login
  // form instead of their dashboard. Redirect — there is nothing to
  // sign in to. (Register keeps its own page: a signed-in user may
  // still create another account from there.)
  // The token must be present too: the in-memory user can outlive the
  // token (session expiry clears the token and lands on /login?expired=1
  // while the user state is still set) — redirecting on the user alone
  // would loop /login <-> /dashboard. With no token, the form (with the
  // session-expired banner) is the right page.
  if (user && getAccessToken()) {
    return <Navigate to={roleHome(user.role)} replace />;
  }

  return (
    <div className="mx-auto max-w-md py-8">
      <Card className="p-6 sm:p-8">
        <h1 className="font-display text-2xl font-extrabold text-forest dark:text-[#EDEBE3]">{t("loginTitle")}</h1>
        <p className="mt-1 text-sm text-muted dark:text-nightmuted">{t("loginSubtitle")}</p>
        {expired && (
          <div className="mt-4 rounded-2xl border border-[#f4e4bf] bg-[#fff8e9] px-4 py-3 text-[13px] font-semibold text-[#80632d] dark:border-[#5c4a1e] dark:bg-[#241c0d] dark:text-[#e8c87a]">
            {t("sessionExpired")}
          </div>
        )}
        <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)} noValidate>
          <Field label={t("email")} required error={errors.email ? t(errors.email.message as string) : undefined}>
            <Input type="email" autoComplete="email" placeholder="you@example.com" {...register("email")} />
          </Field>
          <Field label={t("password")} required error={errors.password ? t(errors.password.message as string) : undefined}>
            <PasswordInput
              autoComplete="current-password"
              showLabel={t("showPassword")}
              hideLabel={t("hidePassword")}
              {...register("password")}
            />
          </Field>
          <Button type="submit" loading={submitting} className="w-full" size="lg">
            {t("login")}
          </Button>
        </form>
        <div className="mt-4 text-center text-sm">
          <Link to="/forgot-password" className="font-bold text-ghorange hover:underline">
            {t("forgotPassword")}
          </Link>
        </div>
        <p className="mt-6 text-center text-sm text-muted dark:text-nightmuted">
          {t("newHere")}{" "}
          <Link to="/register" className="font-bold text-ghorange hover:underline">
            {t("registerLink")}
          </Link>
        </p>
      </Card>
    </div>
  );
}
