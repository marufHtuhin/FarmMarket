import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useLang } from "../../i18n/LanguageContext";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "marigold" | "navgreen";
type Size = "sm" | "md" | "lg";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

const variants: Record<Variant, string> = {
  // GhorerBazar orange is THE action accent.
  primary: "bg-ghorange hover:brightness-95 text-white shadow-sm",
  secondary: "bg-mint text-forest hover:bg-ghorange/10 dark:bg-white/10 dark:text-paper dark:hover:bg-white/15",
  // White bg + orange border + orange text (GhorerBazar "Add to Cart" style).
  outline: "border border-ghorange bg-white text-ghorange hover:bg-ghorange/10 dark:border-ghorange dark:bg-transparent dark:text-ghorange dark:hover:bg-white/10",
  ghost: "bg-transparent text-ghorange hover:bg-ghorange/10 dark:text-ghorange dark:hover:bg-white/10",
  danger: "bg-red-600 hover:bg-red-700 text-white",
  marigold: "bg-marigold hover:brightness-95 text-forest",
  // Dark-green Buy Now / nav buttons.
  navgreen: "bg-navgreen hover:bg-navgreen/90 text-white shadow-sm dark:bg-ghorange dark:hover:brightness-95",
};

const sizes: Record<Size, string> = {
  sm: "px-3.5 py-2 text-[13px]",
  md: "px-5 py-2.5 text-sm",
  lg: "px-6 py-3 text-base",
};

export function buttonClasses(variant: Variant = "primary", size: Size = "md", className = ""): string {
  return `inline-flex items-center justify-center gap-2 rounded-full font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`;
}

export function Button({ variant = "primary", size = "md", loading, disabled, className = "", children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={buttonClasses(variant, size, className)}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

/** A link that LOOKS like a button — the single sanctioned pattern for
 *  "go somewhere, styled as a button" (ND-6, SQA 4 Dec). HTML forbids a
 *  <button> inside an <a>, and the repo had 22 such nested pairs; every
 *  one now renders as one <a> carrying the button classes, with the
 *  identical variant/size system as Button. */
export function LinkButton({
  to,
  variant = "primary",
  size = "md",
  className = "",
  children,
  onClick,
}: {
  to: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <Link to={to} onClick={onClick} className={buttonClasses(variant, size, className)}>
      {children}
    </Link>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-3xl border border-line bg-white shadow-card dark:border-nightline dark:bg-nightcard dark:shadow-none ${className}`}>{children}</div>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-muted dark:text-nightmuted" role="status">
      <Loader2 className="h-8 w-8 animate-spin text-ghorange" />
      {label && <span className="text-sm font-semibold">{label}</span>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon?: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-3xl border border-dashed border-line bg-white/60 px-6 py-10 text-center dark:border-nightline dark:bg-nightcard/60">
      {icon}
      <p className="font-display text-base font-bold text-ink dark:text-paper">{title}</p>
      {hint && <p className="max-w-md text-sm text-muted dark:text-nightmuted">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  // ND-10(a) (SQA, 4 Dec): this hardcoded "Try again" was the English
  // button on the /orders/2 "এই অর্ডারটি আপনার নয়" view. `retry` is an
  // existing dictionary key, so the button follows the page language.
  const { t } = useLang();
  return (
    <div className="rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/60 dark:text-red-300">
      <p className="font-bold">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="mt-2 font-bold underline">
          {t("retry")}
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, sub, action }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-extrabold text-forest dark:text-paper sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted dark:text-nightmuted">{sub}</p>}
      </div>
      {action}
    </div>
  );
}
