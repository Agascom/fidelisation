import { type HTMLAttributes, forwardRef } from "react";
import { cn } from "@/utils/cn";

interface CardProps extends HTMLAttributes<HTMLDivElement> {}

export const Card = forwardRef<HTMLDivElement, CardProps>(({ className, ...props }, ref) => {
  return (
    <div
      ref={ref}
      className={cn("bg-white rounded-lg border border-gray-200 shadow-sm p-6", className)}
      {...props}
    />
  );
});

Card.displayName = "Card";

export interface CardHeaderProps extends HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
}

export function CardHeader({ className, title, description, ...props }: CardHeaderProps) {
  return (
    <div className={cn("flex flex-col space-y-1.5 px-6 py-6 sm:px-8", className)} {...props}>
      {title && <h3 className="text-lg font-semibold leading-none tracking-tight">{title}</h3>}
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}

CardHeader.displayName = "CardHeader";

export interface CardContentProps extends HTMLAttributes<HTMLDivElement> {}

export function CardContent({ className, ...props }: CardContentProps) {
  return (
    <div className={cn("px-6 py-0 sm:px-8", className)} {...props} />
  );
}

CardContent.displayName = "CardContent";

export interface CardFooterProps extends HTMLAttributes<HTMLDivElement> {}

export function CardFooter({ className, ...props }: CardFooterProps) {
  return (
    <div className={cn("flex items-center px-6 py-4 sm:px-8", className)} {...props} />
  );
}

CardFooter.displayName = "CardFooter";
