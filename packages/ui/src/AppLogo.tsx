interface AppLogoProps {
  compact?: boolean;
}

export function AppLogo({ compact = false }: AppLogoProps) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold text-emerald-950">
      <span aria-hidden="true" className="text-2xl">
        ◉
      </span>
      {compact ? null : <span>AgriSense AI</span>}
    </span>
  );
}
