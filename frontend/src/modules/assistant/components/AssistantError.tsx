import { AlertCircle, X } from 'lucide-react';

interface AssistantErrorProps {
  message: string;
  onDismiss: () => void;
}

export function AssistantError({ message, onDismiss }: AssistantErrorProps) {
  return (
    <div className="mx-4 mt-3 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs text-red-700">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="p-1 rounded hover:bg-red-100 text-red-600 cursor-pointer"
        aria-label="Dismiss error"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

