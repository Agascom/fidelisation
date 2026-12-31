import { cn } from "@/utils/cn";

interface ProgressBarProps {
  value: number;
  max: number;
  label?: string;
  unit?: string;
  className?: string;
  barClassName?: string;
}

export function ProgressBar({ value, max, label, unit = "tampons", className, barClassName }: ProgressBarProps) {
  const percentage = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const isComplete = value >= max && max > 0;

  return (
    <div className={cn("space-y-1", className)}>
      {label && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-gray-600">{label}</span>
          <span className={cn("font-medium", isComplete ? "text-green-600" : "text-gray-900")}>
            {value} / {max} {unit}
          </span>
        </div>
      )}
      <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
        <div
          className={cn(
            "h-3 rounded-full transition-all duration-500 ease-out",
            isComplete ? "bg-green-500" : "bg-brand-dark",
            barClassName
          )}
          style={{ width: `${percentage}%` }}
        />
      </div>
      {isComplete && (
        <p className="text-xs text-green-600 font-medium">
          🎉 Récompense débloquée !
        </p>
      )}
    </div>
  );
}
