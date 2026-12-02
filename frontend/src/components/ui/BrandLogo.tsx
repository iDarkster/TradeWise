interface BrandLogoProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

/** Shared TradeWise emblem mark used in header and auth cards. */
export function BrandLogo({ size = 36, className, decorative = false }: BrandLogoProps) {
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: "var(--radius-md)",
        backgroundColor: "#ffffff",
        border: "1px solid var(--color-border-default)",
        overflow: "hidden",
      }}
    >
      <img
        src="/tradewise-logo.png"
        alt={decorative ? "" : "TradeWise"}
        aria-hidden={decorative || undefined}
        width={size}
        height={size}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block",
        }}
      />
    </span>
  );
}
