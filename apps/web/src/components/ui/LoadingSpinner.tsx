import React from 'react';

export interface LoadingSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

export const LoadingSpinner: React.FC<LoadingSpinnerProps> = ({
  size = 'md',
  className = '',
  label,
}) => {
  const sizeClasses = {
    sm: 'w-4 h-4 border-2',
    md: 'w-6 h-6 border-2',
    lg: 'w-8 h-8 border-3',
  };

  return (
    <div className={`inline-flex items-center gap-2 ${className}`} role="status">
      <div
        className={`${sizeClasses[size]} border-slate-300 dark:border-slate-600 border-t-brand-600 dark:border-t-brand-400 rounded-full animate-spin`}
      />
      {label && (
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>
      )}
      <span className="sr-only">Loading...</span>
    </div>
  );
};
