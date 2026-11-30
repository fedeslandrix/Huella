import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-dashed border-cocoa-200 bg-white px-6 py-12 text-center shadow-warm ${className}`}
    >
      {icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-200 text-cocoa-700">
          {icon}
        </div>
      )}
      <h3 className="text-base font-bold text-cocoa-900">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-cocoa-600">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
