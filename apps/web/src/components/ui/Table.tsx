import { type HTMLAttributes, forwardRef } from "react";
import { cn } from "@/utils/cn";

interface TableProps extends HTMLAttributes<HTMLTableElement> {}

export const Table = forwardRef<HTMLTableElement, TableProps>(({ className, ...props }, ref) => {
  return (
    <div className="overflow-x-auto">
      <table
        ref={ref}
        className={cn("w-full text-sm text-left", className)}
        {...props}
      />
    </div>
  );
});

Table.displayName = "Table";

export interface TableHeaderProps extends HTMLAttributes<HTMLTableSectionElement> {}

export function TableHeader({ className, ...props }: TableHeaderProps) {
  return (
    <thead className={cn("text-xs uppercase font-semibold text-gray-500 bg-gray-50", className)} {...props} />
  );
}

TableHeader.displayName = "TableHeader";

export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {}

export function TableRow({ className, ...props }: TableRowProps) {
  return (
    <tr
      className={cn("border-b border-gray-200 hover:bg-gray-50 transition-colors", className)}
      {...props}
    />
  );
}

TableRow.displayName = "TableRow";

export interface TableHeadProps extends HTMLAttributes<HTMLTableCellElement> {}

export function TableHead({ className, ...props }: TableHeadProps) {
  return (
    <th
      className={cn("px-6 py-3 font-medium text-gray-900", className)}
      {...props}
    />
  );
}

TableHead.displayName = "TableHead";

export interface TableCellProps extends HTMLAttributes<HTMLTableDataCellElement> {
  colSpan?: number;
  rowSpan?: number;
}

export function TableCell({ className, colSpan, rowSpan, ...props }: TableCellProps) {
  return (
    <td
      className={cn("px-6 py-4 whitespace-nowrap text-gray-900", className)}
      colSpan={colSpan}
      rowSpan={rowSpan}
      {...props}
    />
  );
}

TableCell.displayName = "TableCell";
