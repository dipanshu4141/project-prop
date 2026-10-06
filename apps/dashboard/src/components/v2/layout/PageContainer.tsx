import { cn } from "@/lib/utils";

type PageContainerProps = {
  children:   React.ReactNode;
  className?: string;
};

/**
 * Page gutter is exposed as --gutter so full-bleed sections (filter bars,
 * carousels) can use `-mx-[var(--gutter)] px-[var(--gutter)]` and always
 * match the container padding at every breakpoint — no sideways overflow.
 * Bottom-nav clearance lives in AppShell's <main>, not here.
 */
export function PageContainer({ children, className }: PageContainerProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full max-w-7xl",
        "[--gutter:1rem] sm:[--gutter:1.5rem] lg:[--gutter:2rem]",
        "px-[var(--gutter)] pt-5 pb-8 lg:pt-8 lg:pb-12",
        className,
      )}
    >
      {children}
    </div>
  );
}