'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';
type Size = 'sm' | 'md';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    'bg-cocoa-700 text-cream-50 shadow-sm hover:bg-cocoa-800 focus-visible:ring-cocoa-500 disabled:bg-cocoa-300',
  secondary:
    'border border-cocoa-200 bg-white text-cocoa-800 hover:bg-cream-100 focus-visible:ring-cocoa-400 disabled:bg-cream-100 disabled:text-cocoa-300',
  danger:
    'bg-[#B83B28] text-white shadow-sm hover:bg-[#962D1D] focus-visible:ring-[#B83B28] disabled:opacity-50',
  ghost:
    'text-cocoa-700 hover:bg-cream-200 hover:text-cocoa-900 focus-visible:ring-cocoa-400 disabled:text-cocoa-300',
};

const SIZE_CLASSES: Record<Size, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      )}
      {children}
    </button>
  );
}
