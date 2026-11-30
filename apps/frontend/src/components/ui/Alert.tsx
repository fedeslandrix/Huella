'use client';

import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { Button } from './Button';

type AlertTone = 'error' | 'warning' | 'info' | 'success';

interface AlertProps {
  tone?: AlertTone;
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

const TONE_STYLES: Record<AlertTone, string> = {
  error: 'border-[#E7C2BB] bg-[#FDF3F1] text-[#7D2417]',
  warning: 'border-amber-200 bg-amber-50 text-amber-950',
  info: 'border-cocoa-200 bg-cream-200/70 text-cocoa-900',
  success: 'border-[#C5DEC9] bg-[#F1F8F3] text-[#1F5636]',
};

const TONE_ICONS: Record<AlertTone, typeof AlertCircle> = {
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  success: CheckCircle2,
};

export function Alert({
  tone = 'error',
  title,
  message,
  onRetry,
  retryLabel = 'Reintentar',
  className = '',
}: AlertProps) {
  const Icon = TONE_ICONS[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-col gap-3 rounded-2xl border p-4 shadow-warm sm:flex-row sm:items-center sm:justify-between ${TONE_STYLES[tone]} ${className}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="text-sm">
          {title && <p className="font-semibold">{title}</p>}
          <p className={title ? 'mt-0.5 opacity-90' : ''}>{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          className="shrink-0 self-start sm:self-center"
        >
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
