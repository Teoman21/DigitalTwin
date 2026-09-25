import { toast } from "sonner"

/** "Declined 'Sync with Sam' · Undo". Shown after every L3 action. */
export function showUndoToast(message: string, onUndo: () => void) {
  toast(message, {
    duration: 8000,
    action: {
      label: "Undo",
      onClick: () => {
        onUndo()
        toast("Undone")
      },
    },
  })
}
