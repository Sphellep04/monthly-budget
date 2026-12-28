import { Button } from "@/components/ui/button";
import { PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";

/** Edit and delete at the end of a list row; `name` says what they act on. */
export function RowActions({
  name,
  onEdit,
  onDelete,
}: { name: string; onEdit?: () => void; onDelete: () => void }) {
  return (
    <div className="flex items-center shrink-0 -mr-2">
      {onEdit && (
        <Button
          variant="ghost"
          size="icon"
          onClick={onEdit}
          className="size-10 rounded-full text-muted-foreground"
          aria-label={`Edit ${name}`}
        >
          <PencilSimpleIcon className="size-5" />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        onClick={onDelete}
        className="size-10 rounded-full text-muted-foreground hover:text-destructive"
        aria-label={`Delete ${name}`}
      >
        <TrashIcon className="size-5" />
      </Button>
    </div>
  );
}
