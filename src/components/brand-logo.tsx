import Link from "next/link";

type BrandLogoProps = {
  href?: string;
  tone?: "dark" | "light";
};

export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="36" height="36" rx="10" fill="#0B2545" />
      <rect x="8" y="19" width="4" height="9" rx="1.5" fill="#5EEAD4" />
      <rect x="16" y="13" width="4" height="15" rx="1.5" fill="#2DD4BF" />
      <rect x="24" y="8" width="4" height="20" rx="1.5" fill="#99F6E4" />
      <circle cx="10" cy="12" r="2" fill="#F8FAFC" />
    </svg>
  );
}

export function BrandLogo({ href = "/", tone = "dark" }: BrandLogoProps) {
  const isLight = tone === "light";

  return (
    <Link
      href={href}
      aria-label="EPN Licita — página inicial"
      className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-petrol-600"
    >
      <BrandMark />
      <span className="flex items-baseline gap-1.5 leading-none">
        <span
          className={`text-lg font-extrabold tracking-tight ${
            isLight ? "text-white" : "text-navy-900"
          }`}
        >
          EPN
        </span>
        <span
          className={`text-lg font-semibold tracking-tight ${
            isLight ? "text-petrol-300" : "text-petrol-600"
          }`}
        >
          Licita
        </span>
      </span>
    </Link>
  );
}
