import { ChevronRight } from "lucide-react";

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
}

export function Breadcrumb({ items }: BreadcrumbProps) {
  if (items.length === 0) return null;

  return (
    <nav className="rv-breadcrumb" aria-label="Breadcrumb">
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <span key={index} className="flex items-center gap-1">
            {index > 0 && (
              <ChevronRight
                className="rv-breadcrumb-separator"
                style={{ width: "var(--icon-xs)", height: "var(--icon-xs)" }}
              />
            )}
            {isLast || !item.onClick ? (
              <span className={isLast ? "rv-breadcrumb-current" : ""}>
                {item.label}
              </span>
            ) : (
              <button
                type="button"
                className="rv-breadcrumb-item"
                onClick={item.onClick}
              >
                {item.label}
              </button>
            )}
          </span>
        );
      })}
    </nav>
  );
}
